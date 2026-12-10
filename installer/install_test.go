package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"syscall"
	"testing"
	"time"

	"github.com/renereose/varu/pmtiles"
)

func sum(b []byte) string { h := sha256.Sum256(b); return hex.EncodeToString(h[:]) }

func writeZip(t *testing.T, path string, files map[string]string) {
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	zw := zip.NewWriter(f)
	for name, body := range files {
		hdr := &zip.FileHeader{Name: name, Method: zip.Deflate}
		hdr.SetMode(0o644)
		if strings.HasPrefix(name, "bin/") {
			hdr.SetMode(0o755)
		}
		w, err := zw.CreateHeader(hdr)
		if err != nil {
			t.Fatal(err)
		}
		_, _ = w.Write([]byte(body))
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	f.Close()
}

// TestInstall runs a whole install against a fake release: the bundle,
// a map cut around home, a library book that resumes from an earlier
// run, and the place layers trimmed to the radius.
func TestInstall(t *testing.T) {
	src, target := t.TempDir(), filepath.Join(t.TempDir(), "Varu")
	manifest := `{"schema":1,"region":"ee","map":{"file":"maps/ee.pmtiles","center":[25,58.6],"zoom":6},"routing":{"file":"maps/ee.graph"},
		"places":{"file":"maps/ee.places"},"pois":[{"id":"water","file":"pois/water.geojson","count":2},{"id":"fuel","file":"pois/fuel.geojson","count":1}]}`
	water := `{"type":"FeatureCollection","features":[
		{"type":"Feature","geometry":{"type":"Point","coordinates":[26.73,58.38]},"properties":{}},
		{"type":"Feature","geometry":{"type":"Point","coordinates":[24.75,59.43]},"properties":{}}]}`
	writeZip(t, filepath.Join(src, "varu-ee.zip"), map[string]string{
		"manifest.json": manifest, "app/index.html": "<h1>", "bin/darwin-arm64/varu": "#!",
		"pois/water.geojson": water, "pois/fuel.geojson": `{"features":[]}`,
	})
	writeArchive(t, filepath.Join(src, "ee.pmtiles"))
	book := []byte(strings.Repeat("wikipedia ", 5000))
	roads := []byte("VARUGRPH roads")
	search := []byte("VARUIDX1 index")
	addresses := []byte("varu-places 1")
	for name, body := range map[string][]byte{"book.zim": book, "ee.graph": roads, "wp_2026-11.search": search, "ee.places": addresses} {
		if err := os.WriteFile(filepath.Join(src, name), body, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	bundle, _ := os.ReadFile(filepath.Join(src, "varu-ee.zip"))
	mapFile, _ := os.ReadFile(filepath.Join(src, "ee.pmtiles"))

	srv := httptest.NewServer(http.FileServer(http.Dir(src)))
	defer srv.Close()
	index := &Index{Schema: 1, Regions: []Region{{
		ID: "ee", CountryCode: "EE", Bounds: []float64{21.3, 57.45, 28.3, 59.9},
		Bundle:  Asset{Asset: "varu-ee.zip", Size: int64(len(bundle)), SHA256: sum(bundle), Unpacked: 1000},
		Map:     &Asset{Asset: "ee.pmtiles", Path: "maps/ee.pmtiles", Size: int64(len(mapFile)), SHA256: sum(mapFile)},
		Routing: &Asset{Asset: "ee.graph", Path: "maps/ee.graph", Size: int64(len(roads)), SHA256: sum(roads)},
		Places:  &Asset{Asset: "ee.places", Path: "maps/ee.places", Size: int64(len(addresses)), SHA256: sum(addresses)},
		Pois:    []PoiLayer{{ID: "water"}, {ID: "fuel"}},
		Library: []Book{{Name: "wp", Title: "Wikipedia", File: "wp_2026-11.zim", URL: srv.URL + "/book.zim",
			Size: int64(len(book)), SHA256: sum(book),
			Search: &Asset{Asset: "wp_2026-11.search", Path: "library/wp_2026-11.search", Size: int64(len(search)), SHA256: sum(search)}}},
	}}}

	// Half of the book is already there from an interrupted run.
	if err := os.MkdirAll(filepath.Join(target, "library"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(target, "library", "wp_2026-11.zim.part"), book[:20000], 0o644); err != nil {
		t.Fatal(err)
	}

	// An earlier edition from a previous update.
	for _, old := range []string{"wp_2026-05.zim", "wp_2026-05.search"} {
		if err := os.WriteFile(filepath.Join(target, "library", old), []byte("old"), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	base, _ := url.Parse(srv.URL + "/")
	app := &App{Source: base, Client: srv.Client(), index: index}
	req := Request{Target: target, Region: "ee", Home: &Home{Lat: 58.38, Lon: 26.72, Name: "Tartu"},
		RadiusKm: 10, Pois: []string{"water"}, Library: []string{"wp"}}
	plan := app.plan(req)
	if len(plan.Problems) > 0 {
		t.Fatalf("problems: %+v", plan.Problems)
	}
	if plan.Items[2].Kind != "routing" || plan.Items[3].Kind != "places" || plan.Items[4].Have != 20000 {
		t.Errorf("plan should count the partial book, have=%d", plan.Items[4].Have)
	}
	job := &Job{Target: target, Plan: plan, Source: base, Client: srv.Client()}
	job.Run()
	if p := job.snapshot(); len(p.Errors) > 0 || !p.Finished {
		t.Fatalf("install: %+v", p)
	}
	// The page lists every part, in order, to show which are done.
	if p := job.snapshot(); len(p.Items) != len(plan.Items) || p.Items[2].Kind != "routing" {
		t.Errorf("progress should list the plan's items: %+v", p.Items)
	}

	if got, _ := os.ReadFile(filepath.Join(target, "library", "wp_2026-11.zim")); string(got) != string(book) {
		t.Error("resumed book differs from the original")
	}
	if got, _ := os.ReadFile(filepath.Join(target, "library", "wp_2026-11.search")); string(got) != string(search) {
		t.Error("the book's search index, built with the release, was not installed")
	}
	for _, old := range []string{"wp_2026-05.zim", "wp_2026-05.search"} {
		if _, err := os.Stat(filepath.Join(target, "library", old)); !os.IsNotExist(err) {
			t.Errorf("%s survived the newer edition", old)
		}
	}
	if got, _ := os.ReadFile(filepath.Join(target, "maps", "ee.graph")); string(got) != string(roads) {
		t.Error("road data missing or different")
	}
	if got, _ := os.ReadFile(filepath.Join(target, "maps", "ee.places")); string(got) != string(addresses) {
		t.Error("addresses for search missing or different")
	}
	if info, err := os.Stat(filepath.Join(target, "bin/darwin-arm64/varu")); err != nil || info.Mode()&0o100 == 0 {
		t.Errorf("launcher should be executable: %v %v", info, err)
	}
	if _, err := os.Stat(filepath.Join(target, "pois/fuel.geojson")); !os.IsNotExist(err) {
		t.Error("an unchosen place layer was kept")
	}
	if _, err := openArchive(httpClient(), "file://"+filepath.ToSlash(filepath.Join(target, "maps/ee.pmtiles"))); err != nil {
		t.Errorf("cut map does not open: %v", err)
	}

	var m map[string]any
	raw, _ := os.ReadFile(filepath.Join(target, "manifest.json"))
	if err := json.Unmarshal(raw, &m); err != nil {
		t.Fatal(err)
	}
	pois := m["pois"].([]any)
	if len(pois) != 1 || pois[0].(map[string]any)["count"].(float64) != 1 {
		t.Errorf("want only water with the 1 place within 10 km, got %v", pois)
	}
	if m["routing"] == nil || m["places"] == nil {
		t.Error("manifest lost the road data or the addresses")
	}
	if lib := m["library"].([]any); len(lib) != 1 {
		t.Errorf("library = %v", lib)
	}
	if home := m["home"].(map[string]any); home["name"] != "Tartu" || home["radius_km"].(float64) != 10 {
		t.Errorf("home = %v", home)
	}
	if center := m["map"].(map[string]any)["center"].([]any); center[0].(float64) != 26.72 {
		t.Errorf("map should open at home, center = %v", center)
	}
	if m["release"] != version {
		t.Errorf("release = %v, want %q, so the apps can tell old data", m["release"], version)
	}

	// An update starts from what was chosen.
	got := installedChoices(target)
	want := &Earlier{Request{Target: target, Region: "ee", Home: &Home{Lat: 58.38, Lon: 26.72, Name: "Tartu"},
		RadiusKm: 10, Pois: []string{"water"}, Library: []string{"wp"}}, []string{"water", "fuel"}, []string{"wp"}}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("earlier choices %+v, want %+v", got, want)
	}
	if installedChoices(t.TempDir()) != nil {
		t.Error("an empty folder has no earlier choices")
	}
}

// TestInstallTwoCountries puts Estonia and Latvia on one drive, asked for in
// the other order: the country with the home in it comes first, the map is
// one file with both countries' tiles, and the manifest lists both.
func TestInstallTwoCountries(t *testing.T) {
	src, target := t.TempDir(), filepath.Join(t.TempDir(), "Varu")
	manifest := func(id, lang, name string, layers ...string) string {
		var pois []string
		for _, l := range layers {
			pois = append(pois, `{"id":"`+l+`","file":"pois/`+l+`.geojson","label":{"en":"`+l+`","`+lang+`":"`+l+` `+lang+`"},"color":"#111","count":9}`)
		}
		return `{"schema":1,"region":"` + id + `","name":{"en":"Varu – ` + name + `"},"languages":["` + lang + `","en"],` +
			`"map":{"file":"maps/` + id + `.pmtiles","bounds":[1,2,3,4],"center":[25,58.6],"zoom":6.5},` +
			`"routing":{"file":"maps/` + id + `.graph","size":14},"places":{"file":"maps/` + id + `.places"},"pois":[` + strings.Join(pois, ",") + `]}`
	}
	point := func(id string, lon, lat float64) string {
		return fmt.Sprintf(`{"type":"Feature","id":%q,"geometry":{"type":"Point","coordinates":[%v,%v]},"properties":{}}`, id, lon, lat)
	}
	layer := func(features ...string) string {
		return `{"type":"FeatureCollection","features":[` + strings.Join(features, ",") + `]}`
	}
	// node/2 lies on the border and is in both countries' data.
	writeZip(t, filepath.Join(src, "varu-ee.zip"), map[string]string{
		"manifest.json": manifest("ee", "et", "Estonia", "water", "shelter"), "app/index.html": "<h1>", "app/guides.json": `{"ee":1}`,
		"pois/water.geojson":   layer(point("node/1", 26.73, 58.38), point("node/2", 27.0, 57.6)),
		"pois/shelter.geojson": layer(point("node/9", 26.7, 58.4)),
	})
	writeZip(t, filepath.Join(src, "varu-lv.zip"), map[string]string{
		"manifest.json": manifest("lv", "lv", "Latvia", "water", "hospital"), "app/index.html": "<h1>LV", "app/guides.json": `{"lv":1}`,
		"pois/water.geojson":    layer(point("node/2", 27.0, 57.6), point("node/3", 24.1, 56.95)),
		"pois/hospital.geojson": layer(point("node/5", 24.1, 56.95)),
		"pois/spring.geojson":   layer(point("node/6", 24.1, 56.95)),
	})
	writeArchive(t, filepath.Join(src, "ee.pmtiles"))
	riga := map[uint64]string{pmtiles.ZxyToID(0, 0, 0): "lv-root", pmtiles.ZxyToID(5, lonToX(24.1, 5), latToY(56.95, 5)): "lv-riga"}
	writeTiles(t, filepath.Join(src, "lv.pmtiles"), riga, pmtiles.Header{
		MinLonE7: 209000000, MinLatE7: 556000000, MaxLonE7: 283000000, MaxLatE7: 581000000, MaxZoom: 5})
	files := map[string]string{"ee.graph": "VARUGRPH ee", "lv.graph": "VARUGRPH lv", "ee.places": "places ee", "lv.places": "places lv",
		"book.zim": strings.Repeat("wikipedia ", 100), "med.zim": strings.Repeat("medicine ", 100)}
	for name, body := range files {
		if err := os.WriteFile(filepath.Join(src, name), []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	srv := httptest.NewServer(http.FileServer(http.Dir(src)))
	defer srv.Close()
	asset := func(name, path string) *Asset {
		raw, _ := os.ReadFile(filepath.Join(src, name))
		return &Asset{Asset: name, Path: path, Size: int64(len(raw)), SHA256: sum(raw)}
	}
	bundle := func(name string) Asset { a := asset(name, ""); a.Unpacked = 1000; return *a }
	book := func(name, file, url, lang string) Book {
		raw, _ := os.ReadFile(filepath.Join(src, url))
		return Book{Name: name, Title: name, Language: lang, File: file, URL: srv.URL + "/" + url, Size: int64(len(raw)), SHA256: sum(raw)}
	}
	index := &Index{Schema: 1, Regions: []Region{
		{ID: "ee", CountryCode: "EE", Name: map[string]string{"en": "Varu – Estonia", "et": "Varu – Eesti"}, Languages: []string{"et", "en"},
			Bounds: []float64{21.3, 57.45, 28.3, 59.9}, Center: []float64{25, 58.65}, Bundle: bundle("varu-ee.zip"),
			Map: asset("ee.pmtiles", "maps/ee.pmtiles"), Routing: asset("ee.graph", "maps/ee.graph"), Places: asset("ee.places", "maps/ee.places"),
			Pois:    []PoiLayer{{ID: "water"}, {ID: "shelter"}},
			Library: []Book{book("wp_et", "wp_et_2026-11.zim", "book.zim", "et"), book("med", "med_2026-11.zim", "med.zim", "en")}},
		{ID: "lv", CountryCode: "LV", Name: map[string]string{"en": "Varu – Latvia", "lv": "Varu – Latvija"}, Languages: []string{"lv", "en"},
			Bounds: []float64{20.9, 55.6, 28.3, 58.1}, Center: []float64{24.6, 56.9}, Bundle: bundle("varu-lv.zip"),
			Map: asset("lv.pmtiles", "maps/lv.pmtiles"), Routing: asset("lv.graph", "maps/lv.graph"), Places: asset("lv.places", "maps/lv.places"),
			Pois:    []PoiLayer{{ID: "water", Label: map[string]string{"en": "water", "lv": "water lv"}}, {ID: "hospital", Label: map[string]string{"en": "Hospitals", "lv": "Slimnīcas"}, Color: "#c62828", Default: true}, {ID: "spring"}},
			Library: []Book{book("wp_lv", "wp_lv_2026-11.zim", "book.zim", "lv"), book("med", "med_2026-11.zim", "med.zim", "en")}},
	}}

	base, _ := url.Parse(srv.URL + "/")
	app := &App{Source: base, Client: srv.Client(), index: index}
	req := Request{Target: target, Region: "lv", Regions: []string{"lv", "ee", "lv"}, Home: &Home{Lat: 58.38, Lon: 26.72, Name: "Tartu"},
		Pois: []string{"water", "shelter", "hospital"}, Library: []string{"wp_lv", "med"}}
	plan := app.plan(req)
	if len(plan.Problems) > 0 || len(plan.Warnings) > 0 {
		t.Fatalf("problems %+v, warnings %+v", plan.Problems, plan.Warnings)
	}
	if plan.req.Region != "ee" || !reflect.DeepEqual(plan.req.Regions, []string{"ee", "lv"}) {
		t.Errorf("home country %q of %v; want ee first", plan.req.Region, plan.req.Regions)
	}
	var kinds []string
	for _, it := range plan.Items {
		kinds = append(kinds, it.Kind)
	}
	if want := []string{"app", "app", "map", "routing", "routing", "places", "places", "book", "book"}; !reflect.DeepEqual(kinds, want) {
		t.Errorf("plan is %v, want %v", kinds, want)
	}
	if plan.Items[2].merge == nil || plan.Items[1].extra != true || plan.Items[0].extra {
		t.Errorf("the map should be merged and only the second bundle extra: %+v", plan.Items)
	}
	// Elsewhere in the world: no country holds the home.
	away := req
	away.Home = &Home{Lat: 48, Lon: 2}
	if p := app.plan(away); len(p.Warnings) != 1 || p.Warnings[0].Code != "outside" {
		t.Errorf("a home outside every country: %+v", p.Warnings)
	}

	job := &Job{Target: target, Plan: plan, Source: base, Client: srv.Client()}
	job.Run()
	if p := job.snapshot(); len(p.Errors) > 0 || !p.Finished {
		t.Fatalf("install: %+v", p)
	}
	read := func(rel string) string {
		raw, _ := os.ReadFile(filepath.Join(target, filepath.FromSlash(rel)))
		return string(raw)
	}
	if read("app/index.html") != "<h1>" || read("app/guides.json") != `{"ee":1}` ||
		read("app/guides/ee.json") != `{"ee":1}` || read("app/guides/lv.json") != `{"lv":1}` {
		t.Error("the home bundle should be the app, with each country's guide kept apart")
	}
	for _, rel := range []string{"maps/ee.graph", "maps/lv.graph", "maps/ee.places", "maps/lv.places", "library/wp_lv_2026-11.zim", "library/med_2026-11.zim"} {
		if !isFile(filepath.Join(target, rel)) {
			t.Errorf("%s missing", rel)
		}
	}
	if isFile(filepath.Join(target, "maps/lv.pmtiles")) || isFile(filepath.Join(target, "library/wp_et_2026-11.zim")) || isFile(filepath.Join(target, "pois/spring.geojson")) {
		t.Error("a map for each country, an unchosen book or layer was installed")
	}
	merged, err := openArchive(httpClient(), "file://"+filepath.ToSlash(filepath.Join(target, "maps/ee.pmtiles")))
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := mapTile(merged, pmtiles.ZxyToID(5, lonToX(24.1, 5), latToY(56.95, 5))); !ok {
		t.Error("the merged map lacks Riga")
	}
	if merged.Header.MinLonE7 != 209000000 || merged.Header.MaxLatE7 != 599000000 {
		t.Errorf("merged bounds %+v", merged.Header)
	}

	var m map[string]any
	if err := json.Unmarshal([]byte(read("manifest.json")), &m); err != nil {
		t.Fatal(err)
	}
	names := m["name"].(map[string]any)
	if m["region"] != "ee" || !reflect.DeepEqual(m["languages"], []any{"et", "lv", "en"}) ||
		names["en"] != "Varu – Estonia, Latvia" || names["et"] != "Varu – Eesti, Latvia" || names["lv"] != "Varu – Estonia, Latvija" {
		t.Errorf("region %v, languages %v, name %v", m["region"], m["languages"], names)
	}
	regions := m["regions"].([]any)
	if len(regions) != 2 || regions[0].(map[string]any)["id"] != "ee" || regions[1].(map[string]any)["guides"] != "guides/lv.json" ||
		regions[0].(map[string]any)["country_code"] != "EE" || regions[1].(map[string]any)["bounds"].([]any)[1] != 55.6 {
		t.Errorf("regions %v", regions)
	}
	for key, want := range map[string]string{"routing": "maps/ee.graph maps/lv.graph", "places": "maps/ee.places maps/lv.places"} {
		part := m[key].(map[string]any)
		var files []string
		for _, f := range part["files"].([]any) {
			files = append(files, f.(string))
		}
		if part["file"] != strings.Fields(want)[0] || strings.Join(files, " ") != want {
			t.Errorf("%s: %v", key, part)
		}
	}
	if b := m["map"].(map[string]any)["bounds"].([]any); b[0] != 20.9 || b[1] != 55.6 || b[2] != 28.3 || b[3] != 59.9 {
		t.Errorf("map bounds %v", b)
	}
	counts := map[string]float64{}
	labels := map[string]map[string]any{}
	for _, l := range m["pois"].([]any) {
		layer := l.(map[string]any)
		counts[layer["id"].(string)] = layer["count"].(float64)
		labels[layer["id"].(string)] = layer["label"].(map[string]any)
	}
	if !reflect.DeepEqual(counts, map[string]float64{"water": 3, "shelter": 1, "hospital": 1}) {
		t.Errorf("layers %v: want water without its duplicate, shelter and hospital", counts)
	}
	if labels["water"]["lv"] != "water lv" || labels["water"]["et"] != "water et" || labels["hospital"]["lv"] != "Slimnīcas" {
		t.Errorf("labels %v", labels)
	}
	if !reflect.DeepEqual(m["pois_offered"], []any{"water", "shelter", "hospital", "spring"}) {
		t.Errorf("offered %v", m["pois_offered"])
	}
	if lib := m["library"].([]any); len(lib) != 2 {
		t.Errorf("library %v", lib)
	}

	got := installedChoices(target)
	if got == nil || got.Region != "ee" || !reflect.DeepEqual(got.Regions, []string{"ee", "lv"}) {
		t.Errorf("earlier choices %+v", got)
	}
}

// mapTile reports whether the archive addresses the tile.
func mapTile(a *Archive, id uint64) (pmtiles.Entry, bool) {
	for _, e := range a.Entries {
		if id >= e.TileID && id < e.TileID+uint64(e.RunLength) {
			return e, true
		}
	}
	return pmtiles.Entry{}, false
}

func TestExtractRefusesEscapes(t *testing.T) {
	dir := t.TempDir()
	writeZip(t, filepath.Join(dir, "bad.zip"), map[string]string{"../evil.txt": "x"})
	if err := extract(filepath.Join(dir, "bad.zip"), filepath.Join(dir, "out"), false); err == nil {
		t.Fatal("an entry outside the target was accepted")
	}
	if _, err := os.Stat(filepath.Join(dir, "evil.txt")); !os.IsNotExist(err) {
		t.Fatal("file written outside the target")
	}
}

func TestTakeExtrasRefusesEscapes(t *testing.T) {
	dir := t.TempDir()
	writeZip(t, filepath.Join(dir, "bad.zip"), map[string]string{"../pois/water.geojson": "x"})
	if err := takeExtras(filepath.Join(dir, "bad.zip"), filepath.Join(dir, "out"), "lv", []string{"water"}); err == nil {
		t.Fatal("an entry outside the target was accepted")
	}
}

func TestAPIGuards(t *testing.T) {
	app := &App{Token: "secret", index: &Index{Schema: 1}}
	h := app.Handler("127.0.0.1:8470")
	for _, c := range []struct {
		host, token string
		want        int
	}{
		{"127.0.0.1:8470", "secret", 200},
		{"127.0.0.1:8470", "", 403},          // another website's page has no token
		{"evil.example:8470", "secret", 403}, // DNS rebinding
	} {
		req := httptest.NewRequest("GET", "/api/state", nil)
		req.Host = c.host
		req.Header.Set("X-Token", c.token)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != c.want {
			t.Errorf("host %s token %q: %d, want %d", c.host, c.token, rec.Code, c.want)
		}
	}
}

// The page's stylesheet fetches its fonts without a token, from this
// machine only.
func TestFontsServed(t *testing.T) {
	app := &App{Token: "secret", index: &Index{Schema: 1}}
	h := app.Handler("127.0.0.1:8470")
	for _, c := range []struct {
		host, path string
		want       int
	}{
		{"127.0.0.1:8470", "/fonts/Inter.woff2", 200},
		{"127.0.0.1:8470", "/fonts/InterTight-SemiBold.woff2", 200},
		{"127.0.0.1:8470", "/fonts/missing.woff2", 404},
		{"evil.example:8470", "/fonts/Inter.woff2", 403},
	} {
		req := httptest.NewRequest("GET", c.path, nil)
		req.Host = c.host
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != c.want {
			t.Errorf("%s %s: %d, want %d", c.host, c.path, rec.Code, c.want)
		}
	}
}

// A failed road data download must not leave the viewer offering
// directions, nor a failed address download a search box.
func TestManifestDropsMissingRouting(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "manifest.json"), []byte(`{"routing":{"file":"maps/ee.graph"},"places":{"file":"maps/ee.places"}}`), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := writeManifest(dir, []*Region{{Routing: &Asset{Path: "maps/ee.graph"}, Places: &Asset{Path: "maps/ee.places"}}}, Request{}, "", ""); err != nil {
		t.Fatal(err)
	}
	if raw, _ := os.ReadFile(filepath.Join(dir, "manifest.json")); strings.Contains(string(raw), "routing") || strings.Contains(string(raw), "places") {
		t.Errorf("manifest still offers routing or search: %s", raw)
	}
}

func TestStickGetsDesktopApps(t *testing.T) {
	index := &Index{Schema: 1, Regions: []Region{{ID: "ee", Bundle: Asset{Asset: "varu-ee.zip"}}},
		Desktop: []Asset{{Asset: "Varu-macOS.dmg", Path: "Varu-macOS.dmg", Size: 5}}}
	req := Request{Target: t.TempDir(), Region: "ee"}
	if folder := makePlan(index, req, false, nil); len(folder.Items) != 1 {
		t.Errorf("a folder on this computer got %+v", folder.Items)
	}
	stick := makePlan(index, req, true, nil)
	if len(stick.Items) != 2 || stick.Items[1].Kind != "desktop" || stick.Items[1].dest != filepath.Join(req.Target, "Varu-macOS.dmg") {
		t.Errorf("a stick got %+v", stick.Items)
	}
	// The temp folder is APFS, ext4 or NTFS: as a stick, not every computer could read it.
	if !slices.ContainsFunc(stick.Problems, func(p Problem) bool { return p.Code == "portable" }) {
		t.Errorf("a stick only some computers read was accepted: %+v", stick.Problems)
	}
}

// Updating must not rewrite a program in place (macOS then kills it).
func TestExtractReplacesFiles(t *testing.T) {
	dir := t.TempDir()
	archive, out := filepath.Join(dir, "a.zip"), filepath.Join(dir, "out")
	writeZip(t, archive, map[string]string{"bin/varu": "new"})
	if err := os.MkdirAll(filepath.Join(out, "bin"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(out, "bin/varu"), []byte("old"), 0o755); err != nil {
		t.Fatal(err)
	}
	before, _ := os.Stat(filepath.Join(out, "bin/varu"))
	if err := extract(archive, out, false); err != nil {
		t.Fatal(err)
	}
	after, _ := os.Stat(filepath.Join(out, "bin/varu"))
	if got, _ := os.ReadFile(filepath.Join(out, "bin/varu")); string(got) != "new" || os.SameFile(before, after) {
		t.Errorf("want a new file with the new content, got %q (same file: %v)", got, os.SameFile(before, after))
	}
}

// A drive that drops out for a moment (writes fail) must not fail the
// download when it comes back.
func TestDownloadSurvivesDriveDropout(t *testing.T) {
	body := []byte(strings.Repeat("road data ", 1000))
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.ServeContent(w, r, "ee.graph", time.Time{}, bytes.NewReader(body))
	}))
	defer srv.Close()
	stick := filepath.Join(t.TempDir(), "stick")
	if err := os.Mkdir(stick, 0o500); err != nil { // "gone": nothing can be written
		t.Fatal(err)
	}
	defer os.Chmod(stick, 0o755)
	saved := diskPause
	diskPause = 50 * time.Millisecond
	defer func() { diskPause = saved }()
	go func() { time.Sleep(20 * time.Millisecond); os.Chmod(stick, 0o755) }() // back again

	j := &Job{Client: srv.Client()}
	it := &Item{Kind: "routing", Title: "ee.graph", Size: int64(len(body)), url: srv.URL + "/ee.graph",
		sha256: sum(body), dest: filepath.Join(stick, "maps", "ee.graph")}
	if err := j.fetch(it); err != nil {
		t.Fatalf("after the drive came back: %v", err)
	}
	if got, _ := os.ReadFile(it.dest); !bytes.Equal(got, body) || j.done.Load() != int64(len(body)) {
		t.Errorf("file %d bytes, progress %d, want %d", len(got), j.done.Load(), len(body))
	}
}

// What a failing drive is called depends on the device and on what failed.
func TestDiskTroubleWording(t *testing.T) {
	pe := func(e error) error {
		return &os.PathError{Op: "write", Path: "/storage/1234-5678/varu-ee.zip.part", Err: e}
	}
	for _, c := range []struct {
		name  string
		err   error
		phone bool
		want  string
		not   string
	}{
		{"stick", pe(syscall.EIO), false, "plugged in firmly", ""},
		{"phone", pe(syscall.EIO), true, "memory card", "stick"},
		{"phone full", pe(syscall.ENOSPC), true, "not enough free space", "stick"},
		{"stick full", pe(syscall.ENOSPC), false, "drive is full", ""},
		{"phone too big", pe(syscall.EFBIG), true, "exFAT", "stick"},
		{"stick too big", pe(syscall.EFBIG), false, "format of this drive", ""},
	} {
		err := diskTrouble(c.err, c.phone)
		if !strings.Contains(err.Error(), c.want) || (c.not != "" && strings.Contains(err.Error(), c.not)) {
			t.Errorf("%s: %q", c.name, err)
		}
		var d detailed
		if !errors.As(err, &d) || !strings.Contains(d.detail, "varu-ee.zip.part") || !strings.Contains(d.detail, "errno") {
			t.Errorf("%s: details %q", c.name, d.detail)
		}
	}
}

// Storage that lacks an operation, or refuses access, is not a drive that
// stopped responding, and waiting for it to come back is pointless.
func TestUnsupportedIsNotDriveTrouble(t *testing.T) {
	for _, e := range []error{syscall.ENOSYS, syscall.EINVAL, syscall.ENOTSUP, syscall.EOPNOTSUPP, syscall.EACCES, syscall.EPERM, syscall.EROFS} {
		err := &os.PathError{Op: "truncate", Path: "/storage/emulated/0/x.part", Err: e}
		if settled(err) != unsupported(err) {
			t.Errorf("%v: retried or not wrongly", e)
		}
		for _, phone := range []bool{true, false} {
			if msg := diskTrouble(err, phone).Error(); strings.Contains(msg, "stopped responding") {
				t.Errorf("%v (phone %v): %q", e, phone, msg)
			}
		}
	}
	if settled(&os.PathError{Op: "write", Path: "x", Err: syscall.EIO}) {
		t.Error("EIO is not retried")
	}
}

// A job that gives up on a drive reports the system's words next to the message.
func TestFailKeepsDetails(t *testing.T) {
	j := &Job{}
	j.fail(fmt.Errorf("varu-ee.zip: %w", diskTrouble(&os.PathError{Op: "write", Path: "/x", Err: syscall.EIO}, true)))
	j.fail(errors.New("plain"))
	p := j.snapshot()
	if len(p.Errors) != 2 || len(p.Details) != 1 || !strings.Contains(p.Details[0], "input/output error") {
		t.Errorf("errors %q, details %q", p.Errors, p.Details)
	}
}

// A stick shows Varu for each system and the README; the rest is hidden.
func TestPrepareStick(t *testing.T) {
	root := t.TempDir()
	for _, name := range []string{"app/", "maps/", "manifest.json", "Start-Windows.bat", "README.txt", "Varu-Windows.exe", "Varu-macOS.dmg"} {
		if strings.HasSuffix(name, "/") {
			os.Mkdir(filepath.Join(root, name), 0o755)
		} else {
			os.WriteFile(filepath.Join(root, name), []byte("x"), 0o644)
		}
	}
	prepareStick(root)
	list, _ := os.ReadFile(filepath.Join(root, ".hidden"))
	hidden := strings.Fields(string(list))
	for _, want := range []string{"app", "maps", "manifest.json", "Start-Windows.bat", "autorun.inf", "autorun.sh", "varu.ico", ".VolumeIcon.icns", ".hidden"} {
		if !slices.Contains(hidden, want) {
			t.Errorf("%s is not hidden: %v", want, hidden)
		}
	}
	for _, shown := range stickShown {
		if slices.Contains(hidden, shown) {
			t.Errorf("%s is hidden", shown)
		}
	}
	if inf, _ := os.ReadFile(filepath.Join(root, "autorun.inf")); !strings.Contains(string(inf), "icon=varu.ico") {
		t.Errorf("autorun.inf: %q", inf)
	}
}

func TestRemoveOlderEditions(t *testing.T) {
	dir := t.TempDir()
	gone := []string{"wp_2026-03.zim", "wp_2026-03.search", "wp_2025-11.zim.part", "wp_2026-03.search.part"}
	kept := []string{"wp_2026-11.zim", "wp_2026-11.search", "wp_2026-11.search.part", "wp_2027-01.zim",
		"wp_extra_2026-03.zim", "undated.zim", "notes.txt"}
	for _, name := range append(slices.Clone(gone), kept...) {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	removeOlderEditions(dir, "undated.zim")
	for _, name := range gone {
		if _, err := os.Stat(filepath.Join(dir, name)); err != nil {
			t.Errorf("an undated book removed %s", name)
		}
	}
	removeOlderEditions(dir, "wp_2026-11.zim")
	for _, name := range gone {
		if _, err := os.Stat(filepath.Join(dir, name)); !os.IsNotExist(err) {
			t.Errorf("%s should be removed", name)
		}
	}
	for _, name := range kept {
		if _, err := os.Stat(filepath.Join(dir, name)); err != nil {
			t.Errorf("%s should stay: %v", name, err)
		}
	}
}

func TestReplacesOlder(t *testing.T) {
	target := "drive"
	book := filepath.Join(target, "library", "wp_2026-11.zim")
	for _, c := range []struct {
		it   Item
		want bool
	}{
		{Item{Kind: "book", dest: book, Size: 10}, true},
		{Item{Kind: "book", dest: book, sha256: "ab"}, true},
		// Nothing checked the download: it may be a captive portal's page.
		{Item{Kind: "book", dest: book}, false},
		// A search file whose path left library/.
		{Item{Kind: "book", dest: filepath.Join(target, "maps", "x_2026-11.zim"), Size: 10}, false},
		{Item{Kind: "book", dest: filepath.Join(target, "library", "wp_2026-11.search"), Size: 10}, false},
		{Item{Kind: "map", dest: book, Size: 10}, false},
	} {
		if got := replacesOlder(&c.it, target); got != c.want {
			t.Errorf("%+v: got %v", c.it, got)
		}
	}
}

// TestInstallReleaseBook installs a book Varu builds: its archive and search
// index are release files (release: URLs), land in library/, and are listed in
// the manifest; an earlier edition goes.
func TestInstallReleaseBook(t *testing.T) {
	src, target := t.TempDir(), filepath.Join(t.TempDir(), "Varu")
	writeZip(t, filepath.Join(src, "varu-ee.zip"), map[string]string{
		"manifest.json": `{"schema":1,"region":"ee"}`, "app/index.html": "<h1>",
	})
	zim, search := []byte("ZIM handbooks"), []byte("VARUIDX1 handbooks")
	for name, body := range map[string][]byte{"varu-books_2026-12.zim": zim, "varu-books_2026-12.search": search} {
		if err := os.WriteFile(filepath.Join(src, name), body, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	bundle, _ := os.ReadFile(filepath.Join(src, "varu-ee.zip"))
	srv := httptest.NewServer(http.FileServer(http.Dir(src)))
	defer srv.Close()
	index := &Index{Schema: 1, Regions: []Region{{
		ID: "ee", Bounds: []float64{21.3, 57.45, 28.3, 59.9},
		Bundle: Asset{Asset: "varu-ee.zip", Size: int64(len(bundle)), SHA256: sum(bundle), Unpacked: 1000},
		Library: []Book{{Name: "varu-books", Title: "Varu handbooks", Language: "eng", File: "varu-books_2026-12.zim",
			URL: "release:varu-books_2026-12.zim", Size: int64(len(zim)), SHA256: sum(zim), Default: true,
			Search: &Asset{Asset: "varu-books_2026-12.search", Path: "library/varu-books_2026-12.search", Size: int64(len(search)), SHA256: sum(search)}}},
	}}}
	if err := os.MkdirAll(filepath.Join(target, "library"), 0o755); err != nil {
		t.Fatal(err)
	}
	for _, old := range []string{"varu-books_2026-05.zim", "varu-books_2026-05.search"} {
		if err := os.WriteFile(filepath.Join(target, "library", old), []byte("old"), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	base, _ := url.Parse(srv.URL + "/")
	app := &App{Source: base, Client: srv.Client(), index: index}
	plan := app.plan(Request{Target: target, Region: "ee", Pois: []string{}, Library: []string{"varu-books"}})
	if len(plan.Problems) > 0 {
		t.Fatalf("problems: %+v", plan.Problems)
	}
	var books []Item
	for _, it := range plan.Items {
		if it.Kind == "book" {
			books = append(books, it)
		}
	}
	if len(books) != 2 || books[0].url != "release:varu-books_2026-12.zim" || books[1].url != "release:varu-books_2026-12.search" {
		t.Fatalf("book items: %+v", books)
	}
	for _, it := range books {
		if filepath.Dir(it.dest) != filepath.Join(target, "library") {
			t.Errorf("%s goes to %s, not library/", it.Title, it.dest)
		}
	}
	job := &Job{Target: target, Plan: plan, Source: base, Client: srv.Client()}
	if got := job.resolve(books[0].url); got != srv.URL+"/varu-books_2026-12.zim" {
		t.Errorf("release book resolves to %s", got)
	}
	job.Run()
	if p := job.snapshot(); len(p.Errors) > 0 || !p.Finished {
		t.Fatalf("install: %+v", p)
	}
	for name, want := range map[string]string{"varu-books_2026-12.zim": string(zim), "varu-books_2026-12.search": string(search)} {
		if got, _ := os.ReadFile(filepath.Join(target, "library", name)); string(got) != want {
			t.Errorf("%s not installed from the release", name)
		}
	}
	for _, old := range []string{"varu-books_2026-05.zim", "varu-books_2026-05.search"} {
		if isFile(filepath.Join(target, "library", old)) {
			t.Errorf("%s survived the newer edition", old)
		}
	}
	raw, _ := os.ReadFile(filepath.Join(target, "manifest.json"))
	var m struct {
		Library []struct{ File, Name, Title string } `json:"library"`
	}
	if err := json.Unmarshal(raw, &m); err != nil || len(m.Library) != 1 ||
		m.Library[0].File != "library/varu-books_2026-12.zim" || m.Library[0].Name != "varu-books" {
		t.Errorf("manifest library %s (%v)", raw, err)
	}
}

// withVersion runs a test as the given release of the program.
func withVersion(t *testing.T, v string) {
	old := version
	version = v
	t.Cleanup(func() { version = old })
}

func indexJSON(release, needs, app string) string {
	return fmt.Sprintf(`{"schema":1,"release":%q,"needs_app":%q,"app":%q,"regions":[]}`, release, needs, app)
}

// The newest release is installed from when this app can run its content,
// pinned to that release's own folder; in every other case the app's own
// release is used.
func TestNewestReleaseUsed(t *testing.T) {
	withVersion(t, "v0.3.20")
	cases := []struct {
		name, newest string // the newest release's regions.json; "" is unreachable
		wantPinned   string // "" means the app's own release
	}{
		{"usable", indexJSON("v0.3.21", "v0.3.20", "v0.3.20"), "v0.3.21"},
		{"needs a newer app", indexJSON("v0.3.21", "v0.3.21", "v0.3.21"), ""},
		{"unreachable", "", ""},
		{"malformed release", indexJSON("v0.3.21/../x", "v0.3.20", ""), ""},
		{"not newer", indexJSON("v0.3.20", "v0.3.20", ""), ""},
		{"older index without the new keys", `{"schema":1,"regions":[]}`, ""},
		{"unknown schema", strings.Replace(indexJSON("v0.3.21", "v0.3.20", ""), `"schema":1`, `"schema":2`, 1), ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			mux := http.NewServeMux()
			mux.HandleFunc("/own/regions.json", func(w http.ResponseWriter, r *http.Request) {
				_, _ = w.Write([]byte(indexJSON("v0.3.20", "v0.3.0", "")))
			})
			mux.HandleFunc("/latest/regions.json", func(w http.ResponseWriter, r *http.Request) {
				if c.newest == "" {
					http.Error(w, "down", http.StatusBadGateway)
					return
				}
				_, _ = w.Write([]byte(c.newest))
			})
			srv := httptest.NewServer(mux)
			defer srv.Close()
			own, _ := url.Parse(srv.URL + "/own/")
			latest, _ := url.Parse(srv.URL + "/latest/")
			releases, _ := url.Parse(srv.URL + "/dl/")
			app := &App{Source: own, Newest: latest, Releases: releases, Client: srv.Client()}
			index, err := app.loadIndex()
			if err != nil {
				t.Fatal(err)
			}
			want, wantRelease := own.String(), "v0.3.20"
			if c.wantPinned != "" {
				want, wantRelease = srv.URL+"/dl/"+c.wantPinned+"/", c.wantPinned
			}
			if app.Source.String() != want || index.Release != wantRelease {
				t.Errorf("source %s release %s, want %s %s", app.Source, index.Release, want, wantRelease)
			}
		})
	}
}

func TestCheckIndex(t *testing.T) {
	withVersion(t, "v0.3.20")
	drive := t.TempDir()
	if err := os.WriteFile(filepath.Join(drive, "manifest.json"), []byte(`{"release":"v0.3.20"}`), 0o644); err != nil {
		t.Fatal(err)
	}
	read := func(s string) *Index {
		var ix Index
		if err := json.Unmarshal([]byte(s), &ix); err != nil {
			t.Fatal(err)
		}
		return &ix
	}
	cases := []struct {
		name  string
		index string
		drive string
		want  checkResult
	}{
		{"content newer", indexJSON("v0.3.21", "v0.3.20", "v0.3.20"), drive, checkResult{"v0.3.21", ""}},
		{"app newer", indexJSON("v0.3.21", "v0.3.20", "v0.3.21"), drive, checkResult{"v0.3.21", "v0.3.21"}},
		{"content needs a newer app", indexJSON("v0.3.21", "v0.3.21", "v0.3.21"), drive, checkResult{"", "v0.3.21"}},
		{"nothing", indexJSON("v0.3.20", "v0.3.20", "v0.3.20"), drive, checkResult{}},
		{"drive unreadable counts as older", indexJSON("v0.3.20", "v0.3.20", ""), t.TempDir(), checkResult{"v0.3.20", ""}},
		{"index without the new keys", `{"schema":1,"regions":[]}`, drive, checkResult{}},
	}
	for _, c := range cases {
		if got := checkIndex(read(c.index), c.drive); got != c.want {
			t.Errorf("%s: %+v, want %+v", c.name, got, c.want)
		}
	}
	if out, _ := json.Marshal(checkResult{"v0.3.21", ""}); string(out) != `{"content":"v0.3.21","app":""}` {
		t.Errorf("output %s", out)
	}
}

// Offline there is nothing to report: a failure status, and a development
// build with no -source does not even look.
func TestRunCheck(t *testing.T) {
	srv := httptest.NewServer(http.NotFoundHandler())
	url1, _ := url.Parse(srv.URL + "/")
	app := &App{Source: url1, Newest: url1, Releases: url1, Client: srv.Client()}
	withVersion(t, "v0.3.20")
	if code := app.runCheck(t.TempDir(), false); code != 1 {
		t.Errorf("a failing server gave status %d", code)
	}
	srv.Close()
	if code := app.runCheck(t.TempDir(), false); code != 1 {
		t.Errorf("an unreachable server gave status %d", code)
	}
	withVersion(t, "dev")
	if code := app.runCheck(t.TempDir(), false); code != 0 {
		t.Errorf("a development build gave status %d", code)
	}
}

// A map cut from the same source is kept; one made from something else, or
// with no signature on the drive, is cut again.
func TestUnchangedMapKept(t *testing.T) {
	target := t.TempDir()
	region := Region{ID: "ee", Bounds: []float64{21, 57, 28, 60}, Bundle: Asset{Asset: "varu-ee.zip"},
		Map: &Asset{Asset: "ee.pmtiles", Path: "maps/ee.pmtiles", Size: 999, SHA256: "aa"}}
	index := &Index{Schema: 1, Regions: []Region{region}}
	req := Request{Target: target, Region: "ee", Home: &Home{Lat: 58.38, Lon: 26.72}, RadiusKm: 50}
	if err := os.MkdirAll(filepath.Join(target, "maps"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(target, "maps", "ee.pmtiles"), []byte("cut map"), 0o644); err != nil {
		t.Fatal(err)
	}
	opened := 0
	open := func(string) (*Archive, error) { opened++; return nil, errors.New("not reachable in this test") }
	mapItem := func(p Plan) Item {
		for _, it := range p.Items {
			if it.Kind == "map" {
				return it
			}
		}
		t.Fatal("no map in the plan")
		return Item{}
	}

	signature := mapSource([]*Region{&region}, req)
	if signature == "" || signature == mapSource([]*Region{&region}, Request{Home: req.Home, RadiusKm: 80}) {
		t.Fatalf("signature %q should tell radii apart", signature)
	}
	manifest := func(sig string) {
		if err := os.WriteFile(filepath.Join(target, "manifest.json"), []byte(`{"map_source":"`+sig+`"}`), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	manifest(signature)
	plan := makePlan(index, req, false, open)
	it := mapItem(plan)
	if opened != 0 || it.cut != nil || it.merge != nil || it.Cut || it.Size != 7 || it.Have != 7 || it.source != signature {
		t.Errorf("unchanged map should be kept as it is: opened %d, %+v", opened, it)
	}
	if err := (&Job{Target: target, Client: http.DefaultClient}).fetch(&it); err != nil {
		t.Errorf("a kept map should need no download: %v", err)
	}

	manifest("something else")
	makePlan(index, req, false, open)
	if opened != 1 {
		t.Errorf("a map made from something else was not cut again (opened %d)", opened)
	}
}

// The manifest names the map's source only when this run made the map, and
// remembers the books offered.
func TestManifestMapSourceAndBooks(t *testing.T) {
	mapFile := []byte("pmtiles")
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/ee.pmtiles" {
			_, _ = w.Write(mapFile)
			return
		}
		http.NotFound(w, r)
	}))
	defer srv.Close()
	base, _ := url.Parse(srv.URL + "/")
	regions := []*Region{{Library: []Book{{Name: "handbooks"}, {Name: "wp"}}}}
	run := func(asset string) string {
		target := t.TempDir()
		if err := os.WriteFile(filepath.Join(target, "manifest.json"), []byte(`{"map_source":"old"}`), 0o644); err != nil {
			t.Fatal(err)
		}
		item := Item{Kind: "map", Title: asset, Size: int64(len(mapFile)), url: "release:" + asset, sha256: sum(mapFile),
			dest: filepath.Join(target, "maps", "ee.pmtiles"), source: "sig"}
		job := &Job{Target: target, Plan: Plan{Items: []Item{item}, regions: regions, release: "v0.3.21"}, Source: base, Client: srv.Client()}
		job.Run()
		var m map[string]any
		raw, _ := os.ReadFile(filepath.Join(target, "manifest.json"))
		if err := json.Unmarshal(raw, &m); err != nil {
			t.Fatal(err)
		}
		if m["release"] != "v0.3.21" {
			t.Errorf("release = %v, want the index's", m["release"])
		}
		if got := installedChoices(target); got != nil {
			t.Errorf("a manifest without a region is not a Varu: %+v", got)
		}
		books, _ := json.Marshal(m["library_offered"])
		if string(books) != `["handbooks","wp"]` {
			t.Errorf("library_offered = %s", books)
		}
		s, _ := m["map_source"].(string)
		return s
	}
	if got := run("ee.pmtiles"); got != "sig" {
		t.Errorf("map_source after a made map = %q", got)
	}
	if got := run("missing.pmtiles"); got != "" {
		t.Errorf("a failed map step left map_source %q", got)
	}

	// Read back for an update: null when never recorded.
	dir := t.TempDir()
	write := func(s string) {
		if err := os.WriteFile(filepath.Join(dir, "manifest.json"), []byte(s), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write(`{"region":"ee","library_offered":["handbooks"]}`)
	if got := installedChoices(dir); !reflect.DeepEqual(got.Books, []string{"handbooks"}) {
		t.Errorf("books offered = %v", got.Books)
	}
	write(`{"region":"ee"}`)
	if got := installedChoices(dir); got.Books != nil {
		t.Errorf("books offered before they were recorded = %v, want nil", got.Books)
	}
}
