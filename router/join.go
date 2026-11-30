package router

import (
	"errors"
	"math"
	"slices"
	"sort"
	"sync"
)

// Link is a junction two graphs have in common: vertex A of one and vertex
// B of the other lie at the same position. Extracts of neighbouring
// countries keep the roads across their border, and OpenStreetMap nodes
// have the same position in every extract, so the roads that cross the
// border meet at such junctions.
type Link struct{ A, B uint32 }

// Shared finds the junctions two graphs have in common.
func Shared(a, b *Graph) []Link {
	la, ha := a.vertexBounds()
	lb, hb := b.vertexBounds()
	lo := [2]int32{max(la[0], lb[0]), max(la[1], lb[1])}
	hi := [2]int32{min(ha[0], hb[0]), min(ha[1], hb[1])}
	if lo[0] > hi[0] || lo[1] > hi[1] {
		return nil
	}
	inside := func(g *Graph, v int) bool {
		return g.vlat[v] >= lo[0] && g.vlat[v] <= hi[0] && g.vlon[v] >= lo[1] && g.vlon[v] <= hi[1]
	}
	key := func(g *Graph, v uint32) uint64 { return uint64(uint32(g.vlat[v]))<<32 | uint64(uint32(g.vlon[v])) }

	// Sort the junctions of whichever has fewer in the overlap; look the
	// other's up. Positions are stored exactly (1e-7 degrees, as in OSM).
	count := func(g *Graph) (n int) {
		for v := range g.vlat {
			if inside(g, v) {
				n++
			}
		}
		return n
	}
	small, large, swapped, n := a, b, false, count(a)
	if nb := count(b); nb < n {
		small, large, swapped, n = b, a, true, nb
	}
	type entry struct {
		key uint64
		v   uint32
	}
	table := make([]entry, 0, n)
	for v := range small.vlat {
		if inside(small, v) {
			table = append(table, entry{key(small, uint32(v)), uint32(v)})
		}
	}
	slices.SortFunc(table, func(x, y entry) int {
		switch {
		case x.key < y.key:
			return -1
		case x.key > y.key:
			return 1
		}
		return 0
	})
	var out []Link
	for v := range large.vlat {
		if !inside(large, v) {
			continue
		}
		k := key(large, uint32(v))
		for i := sort.Search(len(table), func(i int) bool { return table[i].key >= k }); i < len(table) && table[i].key == k; i++ {
			if swapped {
				out = append(out, Link{uint32(v), table[i].v})
			} else {
				out = append(out, Link{table[i].v, uint32(v)})
			}
		}
	}
	return out
}

// vertexBounds is the box round the graph's junctions: lat, lon.
func (g *Graph) vertexBounds() (lo, hi [2]int32) {
	lo, hi = [2]int32{math.MaxInt32, math.MaxInt32}, [2]int32{math.MinInt32, math.MinInt32}
	for v := range g.vlat {
		lo = [2]int32{min(lo[0], g.vlat[v]), min(lo[1], g.vlon[v])}
		hi = [2]int32{max(hi[0], g.vlat[v]), max(hi[1], g.vlon[v])}
	}
	return lo, hi
}

// Join is a chain of graphs that routes cross, one country's road network
// after the next, at the junctions they share.
type Join struct {
	gs   []*Graph
	off  []uint32            // the number of vertices before each graph
	xfer map[uint32][]uint32 // a vertex across all graphs: the same junction in the neighbouring graphs
	vmax [2]float64
}

// joins holds the graphs of any Join while it searches; taking it first
// keeps two joins over the same graphs from waiting on each other.
var joins sync.Mutex

// NewJoin chains the graphs; links[i] are the junctions graphs[i] and
// graphs[i+1] share (A in the first, B in the second).
func NewJoin(graphs []*Graph, links [][]Link) (*Join, error) {
	if len(graphs) < 2 || len(links) != len(graphs)-1 {
		return nil, errors.New("router: a join needs two or more graphs and the links between them")
	}
	j := &Join{gs: graphs, off: make([]uint32, len(graphs)), xfer: map[uint32][]uint32{}}
	total := uint64(0)
	for i, g := range graphs {
		for _, h := range graphs[:i] {
			if g == h {
				return nil, errors.New("router: a graph twice in a join")
			}
		}
		j.off[i] = uint32(total)
		total += uint64(len(g.vlat))
		for _, m := range []Mode{Foot, Car} {
			j.vmax[m] = max(j.vmax[m], g.vmax[m])
		}
	}
	if total >= math.MaxUint32-2 {
		return nil, errors.New("router: too many junctions to join")
	}
	for i, ls := range links {
		for _, l := range ls {
			if int(l.A) >= len(graphs[i].vlat) || int(l.B) >= len(graphs[i+1].vlat) {
				return nil, errors.New("router: a link beyond its graph")
			}
			a, b := j.off[i]+l.A, j.off[i+1]+l.B
			j.xfer[a] = append(j.xfer[a], b)
			j.xfer[b] = append(j.xfer[b], a)
		}
	}
	return j, nil
}

// split tells which graph a vertex of the whole is in, and which there.
func (j *Join) split(id uint32) (int, uint32) {
	gi := len(j.off) - 1
	for gi > 0 && j.off[gi] > id {
		gi--
	}
	return gi, id - j.off[gi]
}

// A transfer between graphs, in the parent markers below the seeds.
const fromOtherGraph = math.MaxUint32 - 2

// Route finds the quickest route for mode m from a point in the first graph
// to one in the last. The search is A* over all the graphs at once, with
// the shared junctions as free steps between them; the rest is as in
// Graph.Route.
func (j *Join) Route(from, to Point, m Mode) (Route, error) {
	joins.Lock()
	defer joins.Unlock()
	for _, g := range j.gs {
		g.mu.Lock()
		defer g.mu.Unlock()
	}
	first, last := j.gs[0], j.gs[len(j.gs)-1]
	a, ok := first.snap(from, m)
	if !ok {
		return Route{}, ErrStartTooFar
	}
	b, ok := last.snap(to, m)
	if !ok {
		return Route{}, ErrEndTooFar
	}
	for _, g := range j.gs {
		g.prepare()
	}
	var heap []item
	via := map[uint32]uint32{} // the junction a transfer came from
	est := func(id uint32) float64 {
		gi, v := j.split(id)
		g := j.gs[gi]
		return 0.99 * distM(deg(g.vlat[v]), deg(g.vlon[v]), b.at.Lat, b.at.Lon) / j.vmax[m]
	}
	relax := func(id uint32, d float64, parent uint32) {
		gi, v := j.split(id)
		g := j.gs[gi]
		if g.stamp[v] == g.round && float64(g.dist[v]) <= d {
			return
		}
		g.stamp[v], g.dist[v], g.parent[v] = g.round, float32(d), parent
		heap = heapPush(heap, item{f: float32(d + est(id)), g: float32(d), v: id})
	}

	la, lb := float64(first.slen[a.seg]), float64(last.slen[b.seg])
	va, vb := first.speed(a.seg, m), last.speed(b.seg, m)
	if first.usable(a.seg, false, m) {
		relax(j.off[0]+first.sto[a.seg], (la-a.along)/va, seedFwd)
	}
	if first.usable(a.seg, true, m) {
		relax(j.off[0]+first.sfrom[a.seg], a.along/va, seedBwd)
	}

	best, how, end := math.Inf(1), viaNone, uint32(0)
	for len(heap) > 0 {
		var it item
		it, heap = heapPop(heap)
		if float64(it.f) >= best {
			break
		}
		gi, u := j.split(it.v)
		g := j.gs[gi]
		if it.g > g.dist[u] {
			continue
		}
		du := float64(g.dist[u])
		if gi == len(j.gs)-1 {
			if u == g.sfrom[b.seg] && g.usable(b.seg, false, m) && du+b.along/vb < best {
				best, how, end = du+b.along/vb, viaEndFwd, it.v
			}
			if u == g.sto[b.seg] && g.usable(b.seg, true, m) && du+(lb-b.along)/vb < best {
				best, how, end = du+(lb-b.along)/vb, viaEndBwd, it.v
			}
		}
		for _, w := range j.xfer[it.v] {
			wg, wv := j.split(w)
			if h := j.gs[wg]; h.stamp[wv] != h.round || float64(h.dist[wv]) > du {
				via[w] = it.v
				relax(w, du, fromOtherGraph)
			}
		}
		for _, he := range g.adj[g.first[u]:g.first[u+1]] {
			s, rev := he>>1, he&1 == 1
			if !g.usable(s, rev, m) {
				continue
			}
			v := g.sto[s]
			if rev {
				v = g.sfrom[s]
			}
			cost := float64(g.slen[s]) / g.speed(s, m)
			if g.sflags[s]&ferry != 0 {
				cost += ferryWaitS
			}
			relax(j.off[gi]+v, du+cost, he)
		}
	}
	if how == viaNone {
		return Route{}, ErrNotConnected
	}
	return j.path(a, b, best, how, end, via, m), nil
}

// path rebuilds the route's geometry and length from the search, as
// Graph.path does, across the graphs. via says where each transfer came from.
func (j *Join) path(a, b snapResult, cost float64, how int, end uint32, via map[uint32]uint32, m Mode) (r Route) {
	first, last := j.gs[0], j.gs[len(j.gs)-1]
	r = Route{DurationS: cost, SnapFromM: a.off, SnapToM: b.off}
	legs := []leg{{seg: a.seg, g: first}}
	joined := false
	enter := func(g *Graph, s, v uint32) {
		legs = append(legs, leg{seg: s, v: v, at: len(r.Line) - 1, along: r.DistanceM, g: g, join: joined})
		joined = false
	}
	defer func() { r.Steps = first.steps(legs, r.Line, r.DistanceM, m) }()
	add := func(pts []Point) {
		for _, p := range pts {
			if n := len(r.Line); n == 0 || r.Line[n-1] != p {
				r.Line = append(r.Line, p)
			}
		}
	}
	add([]Point{a.at})

	// From the end back to the start: the half-edges taken, with
	// fromOtherGraph where the route changed graphs.
	type hop struct {
		g  *Graph
		he uint32
	}
	var hops []hop
	id, start := end, uint32(0)
	for i := 0; ; i++ {
		if i > len(via)+int(j.off[len(j.gs)-1])+len(last.vlat) {
			panic("router: broken search state") // unreachable: costs are positive
		}
		gi, v := j.split(id)
		g := j.gs[gi]
		p := g.parent[v]
		if p == seedFwd || p == seedBwd {
			start = p
			break
		}
		hops = append(hops, hop{g, p})
		switch s := p >> 1; {
		case p == fromOtherGraph:
			id = via[id]
		case p&1 == 1:
			id = j.off[gi] + g.sto[s]
		default:
			id = j.off[gi] + g.sfrom[s]
		}
	}
	if la := float64(first.slen[a.seg]); start == seedFwd {
		add(first.cut(a.seg, a.along, la))
		r.DistanceM += la - a.along
	} else {
		add(first.cut(a.seg, a.along, 0))
		r.DistanceM += a.along
	}
	for i := len(hops) - 1; i >= 0; i-- {
		g, he := hops[i].g, hops[i].he
		if he == fromOtherGraph {
			joined = true
			continue
		}
		s := he >> 1
		l := float64(g.slen[s])
		if he&1 == 0 {
			enter(g, s, g.sfrom[s])
			add(g.cut(s, 0, l))
		} else {
			enter(g, s, g.sto[s])
			add(g.cut(s, l, 0))
		}
		r.DistanceM += l
		r.Ferry = r.Ferry || g.sflags[s]&ferry != 0
	}
	if lb := float64(last.slen[b.seg]); how == viaEndFwd {
		enter(last, b.seg, last.sfrom[b.seg])
		add(last.cut(b.seg, 0, b.along))
		r.DistanceM += b.along
	} else {
		enter(last, b.seg, last.sto[b.seg])
		add(last.cut(b.seg, lb, b.along))
		r.DistanceM += lb - b.along
	}
	add([]Point{b.at})
	return r
}
