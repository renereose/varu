package main

import (
	"encoding/json"
	"errors"
	"fmt"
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
// that both ends lie in, or, when they lie in different countries, the
// chain of networks between them, joined at the junctions neighbouring
// networks share. Networks are loaded when first needed and kept.
type routes struct {
	root  string
	mu    sync.Mutex
	files []*roadFile
	read  bool

	joinMu sync.Mutex
	pairs  map[[2]int][]router.Link // junctions shared by files i < j, A in i and B in j
	joins  map[string]*router.Join  // by the chain's file numbers
}

// finder is what answers a route: one network or a join of several.
type finder interface {
	Route(from, to router.Point, m router.Mode) (router.Route, error)
}

// maxChain is the most countries a route may cross (start and end included).
const maxChain = 4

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

// graph picks what answers a route. Ends in one country's network use that
// network. Ends in different countries use the chain of networks between
// them; when no chain shares junctions, the best single network holding
// both ends, else errOtherCountry.
func (rt *routes) graph(from, to router.Point, mode router.Mode) (finder, error) {
	files, err := rt.list()
	if err != nil {
		return nil, err
	}
	var inFrom, inTo, both []*roadFile
	for _, f := range files {
		c1, c2 := f.covers(from), f.covers(to)
		if c1 {
			inFrom = append(inFrom, f)
		}
		if c2 {
			inTo = append(inTo, f)
		}
		if c1 && c2 {
			both = append(both, f)
		}
	}
	switch {
	case len(inFrom) == 0:
		return nil, router.ErrStartTooFar
	case len(inTo) == 0:
		return nil, router.ErrEndTooFar
	}
	if len(both) == 1 && len(inFrom) == 1 && len(inTo) == 1 {
		return rt.load(both[0])
	}
	sf, err := rt.nearest(inFrom, from, mode, router.ErrStartTooFar)
	if err != nil {
		return nil, err
	}
	ef, err := rt.nearest(inTo, to, mode, router.ErrEndTooFar)
	if err != nil {
		return nil, err
	}
	if sf == ef {
		return rt.load(sf)
	}
	if j, err := rt.join(files, sf, ef); j != nil || err != nil {
		return j, err
	}
	return rt.within(both, from, to, mode)
}

// nearest picks, of the networks covering p, the one p is closest to a road
// in; tooFar is the error when none has a road near enough.
func (rt *routes) nearest(cands []*roadFile, p router.Point, mode router.Mode, tooFar error) (*roadFile, error) {
	if len(cands) == 1 {
		return cands[0], nil
	}
	var best *roadFile
	bestOff := math.Inf(1)
	for _, f := range cands {
		g, err := rt.load(f)
		if err != nil {
			return nil, err
		}
		if off, ok := g.SnapDistance(p, mode); ok && off < bestOff {
			best, bestOff = f, off
		}
	}
	if best == nil {
		return nil, tooFar
	}
	return best, nil
}

// within picks, of the networks covering both ends, the one the two ends
// are closest to a road in.
func (rt *routes) within(both []*roadFile, from, to router.Point, mode router.Mode) (finder, error) {
	if len(both) == 0 {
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

// touch says whether two countries' areas come near enough for their
// networks to share junctions.
func (f *roadFile) touch(g *roadFile) bool {
	a, b := f.bounds, g.bounds
	if len(a) != 4 || len(b) != 4 {
		return true
	}
	return a[0]-snapSlack <= b[2]+snapSlack && b[0]-snapSlack <= a[2]+snapSlack &&
		a[1]-snapSlack <= b[3]+snapSlack && b[1]-snapSlack <= a[3]+snapSlack
}

// chains lists the ways of going from file a to file b through countries
// that touch, fewest countries first.
func chains(files []*roadFile, a, b int) [][]int {
	var out [][]int
	var walk func(path []int, limit int)
	walk = func(path []int, limit int) {
		at := path[len(path)-1]
		if at == b {
			if len(path) == limit {
				out = append(out, append([]int(nil), path...))
			}
			return
		}
		if len(path) == limit {
			return
		}
	next:
		for k, f := range files {
			if !files[at].touch(f) {
				continue
			}
			for _, p := range path {
				if p == k {
					continue next
				}
			}
			walk(append(path, k), limit)
		}
	}
	for limit := 2; limit <= maxChain; limit++ {
		walk([]int{a}, limit)
	}
	return out
}

// shared finds, once, the junctions files i and j have in common.
func (rt *routes) shared(files []*roadFile, i, j int) ([]router.Link, error) {
	key := [2]int{i, j}
	if i > j {
		key = [2]int{j, i}
	}
	if l, ok := rt.pairs[key]; ok {
		return orient(l, i == key[0]), nil
	}
	gi, err := rt.load(files[key[0]])
	if err != nil {
		return nil, err
	}
	gj, err := rt.load(files[key[1]])
	if err != nil {
		return nil, err
	}
	l := router.Shared(gi, gj)
	if rt.pairs == nil {
		rt.pairs = map[[2]int][]router.Link{}
	}
	rt.pairs[key] = l
	return orient(l, i == key[0]), nil
}

// orient gives links with A in the pair's first file, or swapped.
func orient(l []router.Link, asIs bool) []router.Link {
	if asIs {
		return l
	}
	out := make([]router.Link, len(l))
	for k, x := range l {
		out[k] = router.Link{A: x.B, B: x.A}
	}
	return out
}

// join finds the shortest chain of networks from sf to ef in which each
// neighbouring pair shares junctions, and the join across it; nil when there
// is none.
func (rt *routes) join(files []*roadFile, sf, ef *roadFile) (finder, error) {
	rt.joinMu.Lock()
	defer rt.joinMu.Unlock()
	var a, b int
	for k, f := range files {
		if f == sf {
			a = k
		}
		if f == ef {
			b = k
		}
	}
	for _, chain := range chains(files, a, b) {
		key := fmt.Sprint(chain)
		if j, ok := rt.joins[key]; ok {
			return j, nil
		}
		var gs []*router.Graph
		var links [][]router.Link
		linked := true
		for n, k := range chain {
			g, err := rt.load(files[k])
			if err != nil {
				return nil, err
			}
			gs = append(gs, g)
			if n == 0 {
				continue
			}
			l, err := rt.shared(files, chain[n-1], k)
			if err != nil {
				return nil, err
			}
			if linked = len(l) > 0; !linked {
				break
			}
			links = append(links, l)
		}
		if !linked {
			continue
		}
		j, err := router.NewJoin(gs, links)
		if err != nil {
			return nil, err
		}
		if rt.joins == nil {
			rt.joins = map[string]*router.Join{}
		}
		rt.joins[key] = j
		return j, nil
	}
	return nil, nil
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
