package main

import (
	"encoding/json"
	"errors"
	"io/fs"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"

	"github.com/renereose/varu/router"
)

// routes answers GET /api/route?from=lat,lon&to=lat,lon&mode=foot|car with
// a GeoJSON Feature, using the road network the manifest lists. A drive with
// several countries lists one network each ("files"); a route uses the one
// that both ends lie in. Networks are loaded when first needed and kept.
type routes struct {
	root  string
	mu    sync.Mutex
	files []*roadFile
	read  bool
}

// roadFile is one country's road network.
type roadFile struct {
	rel    string
	bounds []float64 // west, south, east, north of its country; nil when the manifest has none
	g      *router.Graph
}

var (
	errNoGraph      = errors.New("no road data on this drive")
	errOtherCountry = errors.New("the start and destination are in different countries")
)

// snapSlack is how far outside a country's bounds a road may still be
// reached from, in degrees (the router snaps up to 5 km).
const snapSlack = 0.15

func (f *roadFile) covers(p router.Point) bool {
	b := f.bounds
	return len(b) != 4 || (p.Lon >= b[0]-snapSlack && p.Lat >= b[1]-snapSlack && p.Lon <= b[2]+snapSlack && p.Lat <= b[3]+snapSlack)
}

// list reads the manifest's road networks, once.
func (rt *routes) list() ([]*roadFile, error) {
	rt.mu.Lock()
	defer rt.mu.Unlock()
	if rt.read {
		if len(rt.files) == 0 {
			return nil, errNoGraph
		}
		return rt.files, nil
	}
	var m struct {
		Routing struct {
			File  string   `json:"file"`
			Files []string `json:"files"`
		} `json:"routing"`
		Regions []struct {
			ID     string    `json:"id"`
			Bounds []float64 `json:"bounds"`
		} `json:"regions"`
	}
	raw, err := os.ReadFile(filepath.Join(rt.root, "manifest.json"))
	if err != nil || json.Unmarshal(raw, &m) != nil {
		return nil, errNoGraph
	}
	names := m.Routing.Files
	if len(names) == 0 && m.Routing.File != "" {
		names = []string{m.Routing.File}
	}
	for _, name := range names {
		rel := filepath.FromSlash(name)
		if !filepath.IsLocal(rel) {
			continue
		}
		f := &roadFile{rel: rel}
		for _, r := range m.Regions {
			if r.ID+".graph" == filepath.Base(rel) {
				f.bounds = r.Bounds
			}
		}
		rt.files = append(rt.files, f)
	}
	rt.read = true
	if len(rt.files) == 0 {
		return nil, errNoGraph
	}
	return rt.files, nil
}

func (rt *routes) load(f *roadFile) (*router.Graph, error) {
	rt.mu.Lock()
	defer rt.mu.Unlock()
	if f.g != nil {
		return f.g, nil
	}
	g, err := router.Load(filepath.Join(rt.root, f.rel))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, errNoGraph
	}
	if err != nil {
		return nil, err
	}
	f.g = g
	return g, nil
}

// graph picks the network for a route: of those whose country holds both
// ends, the one the two ends are closest to a road in. Ends in different
// countries' networks are errOtherCountry; routes across a border are not
// made.
func (rt *routes) graph(from, to router.Point, mode router.Mode) (*router.Graph, error) {
	files, err := rt.list()
	if err != nil {
		return nil, err
	}
	var both []*roadFile
	var anyFrom, anyTo bool
	for _, f := range files {
		inFrom, inTo := f.covers(from), f.covers(to)
		anyFrom, anyTo = anyFrom || inFrom, anyTo || inTo
		if inFrom && inTo {
			both = append(both, f)
		}
	}
	if len(both) == 0 {
		switch {
		case !anyFrom:
			return nil, router.ErrStartTooFar
		case !anyTo:
			return nil, router.ErrEndTooFar
		}
		return nil, errOtherCountry
	}
	if len(both) == 1 {
		return rt.load(both[0])
	}
	var best *router.Graph
	bestOff := math.Inf(1)
	var snapFrom, snapTo bool
	for _, f := range both {
		g, err := rt.load(f)
		if err != nil {
			return nil, err
		}
		offFrom, okFrom := g.SnapDistance(from, mode)
		offTo, okTo := g.SnapDistance(to, mode)
		snapFrom, snapTo = snapFrom || okFrom, snapTo || okTo
		if okFrom && okTo && offFrom+offTo < bestOff {
			best, bestOff = g, offFrom+offTo
		}
	}
	switch {
	case best != nil:
		return best, nil
	case !snapFrom:
		return nil, router.ErrStartTooFar
	case !snapTo:
		return nil, router.ErrEndTooFar
	}
	return nil, errOtherCountry
}

func (rt *routes) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	from, okFrom := parsePoint(q.Get("from"))
	to, okTo := parsePoint(q.Get("to"))
	mode, err := router.ParseMode(q.Get("mode"))
	if !okFrom || !okTo || err != nil {
		routeError(w, http.StatusBadRequest, "badRequest")
		return
	}
	g, err := rt.graph(from, to, mode)
	for code, want := range map[string]error{
		"startTooFar": router.ErrStartTooFar, "endTooFar": router.ErrEndTooFar, "otherCountry": errOtherCountry,
	} {
		if errors.Is(err, want) {
			routeError(w, http.StatusUnprocessableEntity, code)
			return
		}
	}
	if errors.Is(err, errNoGraph) {
		routeError(w, http.StatusNotFound, "noGraph")
		return
	}
	if err != nil {
		routeError(w, http.StatusInternalServerError, "badGraph")
		return
	}
	route, err := g.Route(from, to, mode)
	for code, want := range map[string]error{
		"startTooFar": router.ErrStartTooFar, "endTooFar": router.ErrEndTooFar,
		"notConnected": router.ErrNotConnected, "noRoute": router.ErrNoRoute,
	} {
		if errors.Is(err, want) {
			routeError(w, http.StatusUnprocessableEntity, code)
			return
		}
	}
	if err != nil {
		routeError(w, http.StatusInternalServerError, "noRoute")
		return
	}

	line := make([][2]float64, 0, len(route.Line)+1)
	for _, p := range route.Line {
		line = append(line, [2]float64{round(p.Lon, 6), round(p.Lat, 6)})
	}
	if len(line) == 1 {
		line = append(line, line[0]) // a LineString needs two positions
	}
	steps := route.Steps
	for i := range steps {
		steps[i].AlongM = math.Round(steps[i].AlongM)
	}
	w.Header().Set("Content-Type", "application/geo+json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"type":     "Feature",
		"geometry": map[string]any{"type": "LineString", "coordinates": line},
		"properties": map[string]any{
			"mode": q.Get("mode"), "distance_m": math.Round(route.DistanceM),
			"duration_s": math.Round(route.DurationS), "ferry": route.Ferry,
			"snap_from_m": math.Round(route.SnapFromM), "snap_to_m": math.Round(route.SnapToM),
			"steps": steps,
		},
	})
}

func routeError(w http.ResponseWriter, status int, code string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": code})
}

// parsePoint reads "lat,lon".
func parsePoint(s string) (router.Point, bool) {
	a, b, ok := strings.Cut(s, ",")
	lat, err1 := strconv.ParseFloat(a, 64)
	lon, err2 := strconv.ParseFloat(b, 64)
	if !ok || err1 != nil || err2 != nil || !(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
		return router.Point{}, false
	}
	return router.Point{Lat: lat, Lon: lon}, true
}

func round(v float64, places int) float64 {
	k := math.Pow(10, float64(places))
	return math.Round(v*k) / k
}
