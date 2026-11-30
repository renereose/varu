package router

import (
	"errors"
	"math"
	"math/rand"
	"testing"
)

// strip is the grid town's junctions in columns lo..hi, and the streets between them.
func strip(ways []Way, nodes map[int64][2]float64, n, lo, hi int) ([]Way, map[int64][2]float64) {
	in := func(id int64) bool { c := int((id - 1) % int64(n)); return c >= lo && c <= hi }
	var w []Way
	for _, x := range ways {
		if in(x.Nodes[0]) && in(x.Nodes[1]) {
			w = append(w, x)
		}
	}
	return w, nodes
}

func TestJoinMatchesOneGraph(t *testing.T) {
	const n = 30
	rnd := rand.New(rand.NewSource(3))
	ways, nodes := gridTown(n, rnd)
	whole := build(t, ways, nodes)
	var gs []*Graph
	for _, c := range [][2]int{{0, 11}, {11, 20}, {20, n - 1}} {
		w, nd := strip(ways, nodes, n, c[0], c[1])
		gs = append(gs, build(t, w, nd))
	}
	links := [][]Link{Shared(gs[0], gs[1]), Shared(gs[1], gs[2])}
	if len(links[0]) != n || len(links[1]) != n {
		t.Fatalf("shared junctions %d and %d, want %d each", len(links[0]), len(links[1]), n)
	}
	if rev := Shared(gs[1], gs[0]); len(rev) != n || gs[1].vpt(rev[0].A) != gs[0].vpt(rev[0].B) {
		t.Errorf("shared the other way round: %d, %v", len(rev), rev[:1])
	}
	if len(Shared(gs[0], gs[2])) != 0 {
		t.Error("the outer strips share no junction")
	}
	j, err := NewJoin(gs, links)
	if err != nil {
		t.Fatal(err)
	}
	for _, m := range []Mode{Car, Foot} {
		for i := 0; i < 40; i++ {
			from := pt(nodes[int64(rnd.Intn(n)*n+rnd.Intn(10)+1)])
			to := pt(nodes[int64(rnd.Intn(n)*n+rnd.Intn(9)+n-9)])
			want, err := whole.Route(from, to, m)
			if err != nil {
				continue // a one-way maze: the whole town has no route either
			}
			got, err := j.Route(from, to, m)
			if err != nil {
				t.Fatalf("mode %d pair %d: %v; the whole town has a route of %.0f s", m, i, err, want.DurationS)
			}
			if math.Abs(got.DurationS-want.DurationS) > 1e-3*want.DurationS+0.01 || math.Abs(got.DistanceM-want.DistanceM) > 1 {
				t.Fatalf("mode %d pair %d: %.1f s %.0f m, whole town %.1f s %.0f m", m, i, got.DurationS, got.DistanceM, want.DurationS, want.DistanceM)
			}
			if !same(got.Line[0], from) || !same(got.Line[len(got.Line)-1], to) {
				t.Fatalf("line runs %v to %v", got.Line[0], got.Line[len(got.Line)-1])
			}
			if got.Steps[0].Type != "depart" || got.Steps[len(got.Steps)-1].Type != "arrive" {
				t.Fatalf("steps %v", got.Steps)
			}
		}
	}
}

// A road straight across two graphs has no step at the junction between them.
func TestJoinSeamlessSteps(t *testing.T) {
	nodes := map[int64][2]float64{1: near(0, 0), 2: near(0, 3), 3: near(0, 6), 4: near(0, 9)}
	named := func(id int64, name string, a, b int64) Way {
		w := road(id, "secondary", a, b)
		w.Tags["name"] = name
		return w
	}
	west := build(t, []Way{named(1, "Pikk", 1, 2), named(2, "Pikk", 2, 3)}, nodes)
	east := build(t, []Way{named(3, "Ilgā", 3, 4), named(4, "Ilgā", 2, 3)}, nodes)
	links := Shared(west, east)
	if len(links) != 2 {
		t.Fatalf("shared %v, want two junctions", links)
	}
	j, err := NewJoin([]*Graph{west, east}, [][]Link{links})
	if err != nil {
		t.Fatal(err)
	}
	r, err := j.Route(pt(nodes[1]), pt(nodes[4]), Car)
	if err != nil {
		t.Fatal(err)
	}
	want := distM(58, 26, 58, 26.009)
	if math.Abs(r.DistanceM-want) > 1 || len(r.Steps) != 2 || r.Steps[0].Name != "Pikk" {
		t.Errorf("%.0f m (want %.0f), steps %+v", r.DistanceM, want, r.Steps)
	}
}

// One-way streets and ferries in the later graph count as in a single graph.
func TestJoinOneWayAndFerry(t *testing.T) {
	nodes := map[int64][2]float64{1: near(0, 0), 2: near(0, 3), 3: near(0, 6), 4: near(1, 6), 5: near(5, 6), 6: near(5, 8)}
	west := build(t, []Way{road(1, "residential", 1, 2), road(2, "residential", 2, 3)}, nodes)
	oneway := road(3, "residential", 3, 4)
	oneway.Tags["oneway"] = "yes"
	ferryWay := tagged(4, map[string]string{"route": "ferry", "duration": "00:10"}, 4, 5)
	east := build(t, []Way{oneway, ferryWay, road(5, "residential", 5, 6), road(6, "residential", 2, 3)}, nodes)
	j, err := NewJoin([]*Graph{west, east}, [][]Link{Shared(west, east)})
	if err != nil {
		t.Fatal(err)
	}
	start, end := pt(nodes[1]), pt(nodes[6])
	r, err := j.Route(start, end, Car)
	if err != nil || !r.Ferry || r.DurationS < ferryWaitS+600 {
		t.Errorf("car over the ferry: %+v, %v", r, err)
	}
	back, err := NewJoin([]*Graph{east, west}, [][]Link{Shared(east, west)})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := back.Route(end, start, Car); !errors.Is(err, ErrNotConnected) {
		t.Errorf("car against the one-way: %v", err)
	}
	if r, err := back.Route(end, start, Foot); err != nil || r.Ferry != true {
		t.Errorf("walking against the one-way: %+v, %v", r, err)
	}
}

func TestJoinErrors(t *testing.T) {
	nodes := map[int64][2]float64{1: near(0, 0), 2: near(0, 3), 3: near(0, 6), 4: near(0, 9)}
	a := build(t, []Way{road(1, "residential", 1, 2), road(2, "residential", 2, 3)}, nodes)
	b := build(t, []Way{road(3, "residential", 3, 4)}, nodes)
	if _, err := NewJoin([]*Graph{a}, nil); err == nil {
		t.Error("a join of one graph")
	}
	if _, err := NewJoin([]*Graph{a, a}, [][]Link{{}}); err == nil {
		t.Error("a join of a graph with itself")
	}
	if _, err := NewJoin([]*Graph{a, b}, [][]Link{{{9, 0}}}); err == nil {
		t.Error("a link beyond its graph")
	}
	j, err := NewJoin([]*Graph{a, b}, [][]Link{Shared(a, b)})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := j.Route(pt(near(50, 0)), pt(nodes[4]), Car); !errors.Is(err, ErrStartTooFar) {
		t.Errorf("start far away: %v", err)
	}
	if _, err := j.Route(pt(nodes[1]), pt(near(50, 0)), Car); !errors.Is(err, ErrEndTooFar) {
		t.Errorf("end far away: %v", err)
	}
	// No shared junction: the search runs dry.
	apart, err := NewJoin([]*Graph{a, b}, [][]Link{nil})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := apart.Route(pt(nodes[1]), pt(nodes[4]), Car); !errors.Is(err, ErrNotConnected) {
		t.Errorf("no link: %v", err)
	}
}
