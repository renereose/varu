package main

import (
	"encoding/json"
	"io"
	"math"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/renereose/varu/router"
	"github.com/renereose/varu/zim"
	"github.com/renereose/varu/zim/zimtest"
)

// newDrive lays out a miniature drive in a temp folder.
func newDrive(t *testing.T) string {
	t.Helper()
	root := t.TempDir()
	files := map[string]string{
		"app/index.html":        "<h1>home</h1>",
		"app/library.html":      "<h1>library</h1>",
		"app/vendor/lib.mjs":    "export default 1;",
		"app/assets/readme.txt": "no index here",
		"app/.secret":           "hidden",
		"maps/ee.pmtiles":       "0123456789",
		"maps/._ee.pmtiles":     "resource fork",
		"pois/hospital.geojson": `{"type":"FeatureCollection","features":[]}`,
		"docs/guide.pdf":        "%PDF-1.4",
		"manifest.json":         `{"schema":1}`,
		"library/notes.txt":     "not served directly",
	}
	for name, body := range files {
		path := filepath.Join(root, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return root
}

func get(t *testing.T, h http.Handler, target string, mod func(*http.Request)) (*http.Response, string) {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, target, nil)
	req.Host = "localhost:8480"
	if mod != nil {
		mod(req)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	res := rec.Result()
	body, _ := io.ReadAll(res.Body)
	return res, string(body)
}

func TestServesAppAndData(t *testing.T) {
	h := NewHandler(Config{Root: newDrive(t), Version: "test"})

	cases := []struct {
		path, wantBody, wantType string
	}{
		{"/", "<h1>home</h1>", "text/html"},
		{"/vendor/lib.mjs", "export default 1;", "text/javascript"},
		{"/pois/hospital.geojson", "FeatureCollection", "application/geo+json"},
		{"/docs/guide.pdf", "%PDF", "application/pdf"},
		{"/manifest.json", `"schema":1`, "application/json"},
		{"/api/status", `"library":false`, "application/json"},
	}
	for _, c := range cases {
		res, body := get(t, h, c.path, nil)
		if res.StatusCode != http.StatusOK {
			t.Errorf("%s: status %d", c.path, res.StatusCode)
		}
		if !strings.Contains(body, c.wantBody) {
			t.Errorf("%s: body %q does not contain %q", c.path, body, c.wantBody)
		}
		if ct := res.Header.Get("Content-Type"); !strings.HasPrefix(ct, c.wantType) {
			t.Errorf("%s: content type %q, want %q", c.path, ct, c.wantType)
		}
	}
}

// PMTiles are read with HTTP Range requests; this is the launcher's core job.
func TestRangeRequests(t *testing.T) {
	h := NewHandler(Config{Root: newDrive(t)})
	res, body := get(t, h, "/maps/ee.pmtiles", func(r *http.Request) {
		r.Header.Set("Range", "bytes=2-5")
	})
	if res.StatusCode != http.StatusPartialContent {
		t.Fatalf("status %d, want 206", res.StatusCode)
	}
	if body != "2345" {
		t.Fatalf("body %q, want 2345", body)
	}
	if got := res.Header.Get("Content-Range"); got != "bytes 2-5/10" {
		t.Fatalf("Content-Range %q", got)
	}
}

func TestHidesDotfilesListingsAndOtherFolders(t *testing.T) {
	h := NewHandler(Config{Root: newDrive(t)})
	// Dotfiles, directory listings, folders without an index page, files in
	// library/ (only books are served), path escapes and bin/ must never be
	// answered with a 200.
	for _, path := range []string{
		"/.secret",
		"/maps/._ee.pmtiles",
		"/maps/",
		"/assets/",
		"/library/notes.txt",
		"/maps/../manifest.json",
		"/bin/linux-amd64/varu",
	} {
		res, body := get(t, h, path, nil)
		if res.StatusCode == http.StatusOK {
			t.Errorf("%s: unexpectedly served %q", path, body)
		}
		if strings.Contains(body, "hidden") || strings.Contains(body, "resource fork") || strings.Contains(body, "not served directly") {
			t.Errorf("%s: leaked protected content", path)
		}
	}
}

func TestHostGuard(t *testing.T) {
	root := newDrive(t)
	evil := func(r *http.Request) { r.Host = "evil.example:8480" }

	res, _ := get(t, NewHandler(Config{Root: root}), "/", evil)
	if res.StatusCode != http.StatusForbidden {
		t.Errorf("local mode: foreign host got %d, want 403", res.StatusCode)
	}
	for _, host := range []string{"localhost:8480", "127.0.0.1:8480", "[::1]:8480", "localhost"} {
		res, _ := get(t, NewHandler(Config{Root: root}), "/", func(r *http.Request) { r.Host = host })
		if res.StatusCode != http.StatusOK {
			t.Errorf("local mode: host %s got %d, want 200", host, res.StatusCode)
		}
	}
	st := newSite(Config{Root: root})
	res, _ = get(t, st.share.handler, "/", func(r *http.Request) { r.Host = "192.168.1.20:8480" })
	if res.StatusCode != http.StatusOK {
		t.Errorf("share server: got %d, want 200", res.StatusCode)
	}
}

func post(t *testing.T, h http.Handler, body string, hdr bool) (*http.Response, string) {
	t.Helper()
	return get(t, h, "/api/share", func(r *http.Request) {
		r.Method = http.MethodPost
		r.Body = io.NopCloser(strings.NewReader(body))
		if hdr {
			r.Header.Set("X-Varu", "1")
		}
	})
}

func TestShare(t *testing.T) {
	st := newSite(Config{Root: newDrive(t), ShareHost: "127.0.0.1"})
	st.share.addrs = func() []string { return []string{"192.168.1.23"} }
	defer st.share.close()

	if res, _ := post(t, st.local, `{"on":true}`, false); res.StatusCode != http.StatusForbidden {
		t.Errorf("no header: got %d, want 403", res.StatusCode)
	}
	if res, _ := post(t, st.share.handler, `{"on":true}`, true); res.StatusCode != http.StatusForbidden {
		t.Errorf("share server: got %d, want 403", res.StatusCode)
	}
	if res, _ := get(t, st.local, "/api/share", nil); res.StatusCode != http.StatusMethodNotAllowed {
		t.Errorf("GET: got %d, want 405", res.StatusCode)
	}
	if _, body := get(t, st.local, "/api/status", nil); !strings.Contains(body, `"lan":false`) || !strings.Contains(body, `"addresses":[]`) {
		t.Errorf("status before: %s", body)
	}

	res, body := post(t, st.local, `{"on":true}`, true)
	if res.StatusCode != http.StatusOK || !strings.Contains(body, `"lan":true`) || !strings.Contains(body, `"http://192.168.1.23:`) || !strings.Contains(body, `"remote":false`) {
		t.Fatalf("on: %d %s", res.StatusCode, body)
	}
	if _, body := get(t, st.share.handler, "/api/status", func(r *http.Request) { r.Host = "192.168.1.23:8481" }); !strings.Contains(body, `"remote":true`) {
		t.Errorf("share status: %s", body)
	}
	if res, _ := get(t, st.local, "/", func(r *http.Request) { r.Host = "evil.example" }); res.StatusCode != http.StatusForbidden {
		t.Errorf("local server foreign host: got %d, want 403", res.StatusCode)
	}

	res, body = post(t, st.local, `{"on":false}`, true)
	if res.StatusCode != http.StatusOK || !strings.Contains(body, `"lan":false`) {
		t.Errorf("off: %d %s", res.StatusCode, body)
	}
}

func TestShareBindFailure(t *testing.T) {
	st := newSite(Config{Root: newDrive(t), ShareHost: "203.0.113.1"})
	res, body := post(t, st.local, `{"on":true}`, true)
	if res.StatusCode != http.StatusInternalServerError || body == "" {
		t.Errorf("got %d %q, want 500 with a message", res.StatusCode, body)
	}
	if _, body := get(t, st.local, "/api/status", nil); !strings.Contains(body, `"lan":false`) {
		t.Errorf("sharing should stay off: %s", body)
	}
}

func TestLibrary(t *testing.T) {
	root := newDrive(t)
	h := NewHandler(Config{Root: root})
	if _, status := get(t, h, "/api/status", nil); !strings.Contains(status, `"library":false`) {
		t.Errorf("no books yet, status %q", status)
	}
	if res, _ := get(t, h, "/library/wikipedia_et/", nil); res.StatusCode != http.StatusNotFound {
		t.Errorf("missing book: %d", res.StatusCode)
	}

	err := zimtest.Write(filepath.Join(root, "library", "wikipedia_et.zim"), []zimtest.Entry{
		{Namespace: 'C', Path: "Tallinn", Title: "Tallinn", MIME: "text/html", Data: []byte("<html><head></head><body>capital</body></html>")},
		{Namespace: 'C', Path: "Tartu", Title: "Tartu", MIME: "text/html", Data: []byte("<p>university</p>")},
		{Namespace: 'C', Path: "Reval", Redirect: "Tallinn"},
		{Namespace: 'C', Path: "images/flag one.png", MIME: "image/png", Data: []byte("PNG!"), Stored: true},
		{Namespace: 'M', Path: "Title", MIME: "text/plain", Data: []byte("Vikipeedia")},
	}, "Tallinn")
	if err != nil {
		t.Fatal(err)
	}
	a, err := zim.Open(filepath.Join(root, "library", "wikipedia_et.zim"))
	if err != nil {
		t.Fatal(err)
	}
	if err := zim.BuildIndex(a, filepath.Join(root, "library", "wikipedia_et.search"), nil); err != nil {
		t.Fatal(err)
	}
	a.Close()
	h = NewHandler(Config{Root: root})
	if _, status := get(t, h, "/api/status", nil); !strings.Contains(status, `"library":true`) {
		t.Errorf("status %q", status)
	}
	if _, books := get(t, h, "/api/library", nil); !strings.Contains(books, `"id":"wikipedia_et","title":"Vikipeedia"`) || !strings.Contains(books, `"search":"ready"`) ||
		!strings.Contains(books, `"home":"/library/wikipedia_et/Tallinn"`) || !strings.Contains(books, `"size":`) {
		t.Errorf("books %s", books)
	}
	// A book opens on its own search page; a redirect title leads to its article.
	if res, page := get(t, h, "/library/wikipedia_et/", nil); res.StatusCode != http.StatusOK || page != "<h1>library</h1>" {
		t.Errorf("book page %d %q", res.StatusCode, page)
	}
	if res, _ := get(t, h, "/library/wikipedia_et/Reval", nil); res.StatusCode != http.StatusFound || res.Header.Get("Location") != "/library/wikipedia_et/Tallinn" {
		t.Errorf("redirect: %d to %q", res.StatusCode, res.Header.Get("Location"))
	}
	res, page := get(t, h, "/library/wikipedia_et/Tallinn", nil)
	if res.StatusCode != http.StatusOK || !strings.Contains(page, `library-bar.js"></script></head><body>capital`) {
		t.Errorf("page %d %q", res.StatusCode, page)
	}
	res, part := get(t, h, "/library/wikipedia_et/images/flag%20one.png", func(r *http.Request) { r.Header.Set("Range", "bytes=1-2") })
	if res.StatusCode != http.StatusPartialContent || part != "NG" || res.Header.Get("Content-Type") != "image/png" {
		t.Errorf("image range: %d %q %s", res.StatusCode, part, res.Header.Get("Content-Type"))
	}
	if res, _ := get(t, h, "/library/wikipedia_et/Pärnu", nil); res.StatusCode != http.StatusNotFound {
		t.Errorf("missing page: %d", res.StatusCode)
	}
	if _, hits := get(t, h, "/api/library/search?q=ta", nil); !strings.Contains(hits, `"title":"Tallinn","url":"/library/wikipedia_et/Tallinn"`) || !strings.Contains(hits, "Tartu") {
		t.Errorf("title search %s", hits)
	}
	if _, hits := get(t, h, "/api/library/search?q=university", nil); !strings.Contains(hits, `"title":"Tartu","url":"/library/wikipedia_et/Tartu","snippet":"`) {
		t.Errorf("text search %s", hits)
	}
	if _, hits := get(t, h, "/api/library/search?q=ta&book=wikipedia_et", nil); !strings.Contains(hits, "Tallinn") {
		t.Errorf("one book's search %s", hits)
	}
	if _, hits := get(t, h, "/api/library/search?q=ta&book=other", nil); strings.Contains(hits, "Tallinn") {
		t.Errorf("another book's search found %s", hits)
	}
}

func TestResolveRoot(t *testing.T) {
	root := newDrive(t)
	got, err := resolveRoot(root)
	if err != nil || got != root {
		t.Errorf("explicit root: %q %v", got, err)
	}
	if _, err := resolveRoot(filepath.Join(root, "maps")); err == nil {
		t.Error("a folder without app/ must be rejected")
	}
}

func TestRouteAPI(t *testing.T) {
	root := newDrive(t)
	h := NewHandler(Config{Root: root})
	if res, body := get(t, h, "/api/route?from=58.38,26.72&to=58.381,26.72&mode=foot", nil); res.StatusCode != 404 ||
		!strings.Contains(body, "noGraph") {
		t.Fatalf("without road data: %d %s", res.StatusCode, body)
	}

	// One street in Tartu, 111 m north to south.
	g, err := router.Build([]router.Way{{ID: 1, Nodes: []int64{1, 2}, Tags: map[string]string{"highway": "residential"}}},
		map[int64][2]float64{1: {58.380, 26.72}, 2: {58.381, 26.72}}, router.Meta{})
	if err != nil {
		t.Fatal(err)
	}
	f, err := os.Create(filepath.Join(root, "maps", "ee.graph"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := g.WriteTo(f); err != nil {
		t.Fatal(err)
	}
	f.Close()
	if err := os.WriteFile(filepath.Join(root, "manifest.json"), []byte(`{"routing":{"file":"maps/ee.graph"}}`), 0o644); err != nil {
		t.Fatal(err)
	}

	h = NewHandler(Config{Root: root})
	for _, c := range []struct {
		query, want string
		status      int
	}{
		{"from=58.380,26.72&to=58.381,26.72&mode=foot", `"distance_m":111`, 200},
		{"from=58.380,26.72&to=58.381,26.72&mode=bike", "badRequest", 400},
		{"from=58.380&to=58.381,26.72&mode=car", "badRequest", 400},
		{"from=59.4,24.7&to=58.381,26.72&mode=car", "startTooFar", 422},
	} {
		res, body := get(t, h, "/api/route?"+c.query, nil)
		if res.StatusCode != c.status || !strings.Contains(body, c.want) {
			t.Errorf("%s: %d %s; want %d with %s", c.query, res.StatusCode, body, c.status, c.want)
		}
	}
}

// A drive with two countries routes inside each and refuses to join them.
func TestRouteTwoCountries(t *testing.T) {
	root := newDrive(t)
	street := func(name string, lat, lon float64) {
		g, err := router.Build([]router.Way{{ID: 1, Nodes: []int64{1, 2}, Tags: map[string]string{"highway": "residential"}}},
			map[int64][2]float64{1: {lat, lon}, 2: {lat + 0.001, lon}}, router.Meta{})
		if err != nil {
			t.Fatal(err)
		}
		f, err := os.Create(filepath.Join(root, "maps", name))
		if err != nil {
			t.Fatal(err)
		}
		if _, err := g.WriteTo(f); err != nil {
			t.Fatal(err)
		}
		f.Close()
	}
	street("ee.graph", 58.380, 26.72)  // Tartu
	street("lv.graph", 56.949, 24.105) // Riga
	for name, manifest := range map[string]string{
		"with country bounds": `{"routing":{"file":"maps/ee.graph","files":["maps/ee.graph","maps/lv.graph"]},"regions":[` +
			`{"id":"ee","bounds":[21.3,57.45,28.3,59.9]},{"id":"lv","bounds":[20.9,55.6,28.3,58.1]}]}`,
		"without": `{"routing":{"file":"maps/ee.graph","files":["maps/ee.graph","maps/lv.graph"]}}`,
	} {
		if err := os.WriteFile(filepath.Join(root, "manifest.json"), []byte(manifest), 0o644); err != nil {
			t.Fatal(err)
		}
		h := NewHandler(Config{Root: root})
		for _, c := range []struct {
			query, want string
			status      int
		}{
			{"from=58.380,26.72&to=58.381,26.72&mode=car", `"distance_m":111`, 200},
			{"from=56.949,24.105&to=56.950,24.105&mode=car", `"distance_m":111`, 200},
			{"from=58.380,26.72&to=56.950,24.105&mode=car", `{"error":"otherCountry"}`, 422},
			{"from=45,10&to=56.950,24.105&mode=car", "startTooFar", 422},
		} {
			res, body := get(t, h, "/api/route?"+c.query, nil)
			if res.StatusCode != c.status || !strings.Contains(body, c.want) {
				t.Errorf("%s, %s: %d %s; want %d with %s", name, c.query, res.StatusCode, body, c.status, c.want)
			}
		}
	}
}

// Parts whose files are missing (a web app install without the map) are
// left out of the manifest the pages read.
func TestManifestLeavesOutMissingParts(t *testing.T) {
	root := newDrive(t)
	manifest := `{"schema":1,"map":{"file":"maps/ee.pmtiles"},"routing":{"file":"maps/ee.graph"},` +
		`"places":{"file":"maps/ee.places"},"pois":[{"id":"hospital","file":"pois/hospital.geojson"},{"id":"water","file":"pois/water.geojson"}]}`
	if err := os.WriteFile(filepath.Join(root, "manifest.json"), []byte(manifest), 0o644); err != nil {
		t.Fatal(err)
	}
	_, body := get(t, NewHandler(Config{Root: root}), "/manifest.json", nil)
	var m struct {
		Map, Routing, Places *struct{ File string }
		Pois                 []struct{ ID string }
		Schema               int
	}
	if err := json.Unmarshal([]byte(body), &m); err != nil {
		t.Fatal(err)
	}
	if m.Map == nil || m.Routing != nil || m.Places != nil || len(m.Pois) != 1 || m.Pois[0].ID != "hospital" || m.Schema != 1 {
		t.Errorf("manifest: %s", body)
	}
}

func TestPickAddrs(t *testing.T) {
	ips := []net.IP{net.ParseIP("127.0.0.1"), net.ParseIP("192.168.64.1"), net.ParseIP("169.254.1.2"),
		net.ParseIP("fe80::1"), net.ParseIP("192.168.1.23")}
	if got := strings.Join(pickAddrs(ips, "192.168.1.23"), " "); got != "192.168.1.23 192.168.64.1" {
		t.Errorf("route first: %s", got)
	}
	if got := strings.Join(pickAddrs(ips, ""), " "); got != "192.168.64.1 192.168.1.23" {
		t.Errorf("no route: %s", got)
	}
	if got := strings.Join(pickAddrs(nil, "10.0.0.5"), " "); got != "10.0.0.5" {
		t.Errorf("route only: %s", got)
	}
}

// Countries whose networks share a junction route across the border, through
// a middle country if need be; without one the ends stay in different countries.
func TestRouteAcrossBorders(t *testing.T) {
	root := newDrive(t)
	road := func(name string, nodes map[int64][2]float64) {
		g, err := router.Build([]router.Way{{ID: 1, Nodes: []int64{1, 2}, Tags: map[string]string{"highway": "primary"}}},
			nodes, router.Meta{})
		if err != nil {
			t.Fatal(err)
		}
		f, err := os.Create(filepath.Join(root, "maps", name))
		if err != nil {
			t.Fatal(err)
		}
		if _, err := g.WriteTo(f); err != nil {
			t.Fatal(err)
		}
		f.Close()
	}
	// Estonia's road ends where Latvia's begins, and Latvia's where Lithuania's does.
	road("ee.graph", map[int64][2]float64{1: {57.95, 26.0}, 2: {57.90, 26.0}})
	road("lv.graph", map[int64][2]float64{1: {57.90, 26.0}, 2: {56.50, 26.0}})
	road("lt.graph", map[int64][2]float64{1: {56.50, 26.0}, 2: {56.49, 26.0}})
	road("fi.graph", map[int64][2]float64{1: {60.17, 24.9}, 2: {60.18, 24.9}})
	const manifest = `{"routing":{"file":"maps/ee.graph","files":["maps/ee.graph","maps/lv.graph","maps/lt.graph","maps/fi.graph"]},"regions":[` +
		`{"id":"ee","bounds":[21.3,57.45,28.3,59.9]},{"id":"lv","bounds":[20.9,55.6,28.3,58.1]},` +
		`{"id":"lt","bounds":[20.9,53.85,26.9,56.5]},{"id":"fi","bounds":[19,59.7,31.6,70.1]}]}`
	if err := os.WriteFile(filepath.Join(root, "manifest.json"), []byte(manifest), 0o644); err != nil {
		t.Fatal(err)
	}
	h := NewHandler(Config{Root: root})
	for _, c := range []struct {
		query    string
		status   int
		distance float64
	}{
		{"from=57.945,26&to=57.905,26&mode=car", 200, 4448},
		{"from=57.945,26&to=56.4905,26&mode=car", 200, 161732},
		{"from=56.4905,26&to=57.945,26&mode=car", 200, 161732},
		{"from=57.945,26&to=60.175,24.9&mode=car", 422, 0},
	} {
		res, body := get(t, h, "/api/route?"+c.query, nil)
		var f struct {
			Properties struct {
				Distance float64 `json:"distance_m"`
				Steps    []any   `json:"steps"`
			} `json:"properties"`
		}
		if res.StatusCode != c.status || json.Unmarshal([]byte(body), &f) != nil {
			t.Errorf("%s: %d %s; want %d", c.query, res.StatusCode, body, c.status)
			continue
		}
		if c.status == 200 && (math.Abs(f.Properties.Distance-c.distance) > 100 || len(f.Properties.Steps) != 2) {
			t.Errorf("%s: %.0f m, %d steps; want %.0f m and 2 steps\n%s", c.query, f.Properties.Distance, len(f.Properties.Steps), c.distance, body)
		}
		if c.status == 422 && !strings.Contains(body, `{"error":"otherCountry"}`) {
			t.Errorf("%s: %s, want otherCountry", c.query, body)
		}
	}
}
