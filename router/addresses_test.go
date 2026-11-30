package router

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// addressExtract: dense nodes with tags (an address, a place, an untagged
// node, a tab in a value) and a closed addressed way over nodes 4-7.
func addressExtract() []byte {
	strs := []string{"", "addr:housenumber", "5", "addr:street", "Riia\tmaantee", "addr:city", "Tartu",
		"place", "village", "name", "Kodu", "population", "123", "addr:parish", "Vara", "addr:county"}
	var st pbw
	for _, s := range strs {
		st.bytes(1, []byte(s))
	}
	ids := []int64{1, 2, 3, 4, 5, 6, 7}
	lat := []int64{580000000, 581000000, 582000000, 583000000, 583000000, 583200000, 583200000}
	lon := []int64{260000000, 261000000, 262000000, 270000000, 270200000, 270200000, 270000000}
	var lats, lons []int64
	for i := range ids {
		lats = append(lats, lat[i])
		lons = append(lons, lon[i])
	}
	var dense pbw
	dense.packed(1, deltas(ids))
	dense.packed(8, deltas(lats))
	dense.packed(9, deltas(lons))
	dense.packed(10, []uint64{
		1, 2, 3, 4, 5, 6, 13, 14, 0, // node 1: address with a tab, parish
		7, 8, 9, 10, 11, 12, 0, // node 2: place with population
		0,                     // node 3: no tags
		7, 8, 9, 10, 11, 6, 0, // node 4: place, population not a number
		0, 0, 0})
	var group pbw
	group.bytes(2, dense.b)
	var nodes pbw
	nodes.bytes(1, st.b)
	nodes.bytes(2, group.b)

	var way pbw
	way.varint(1, 90)
	way.packed(2, []uint64{1, 3})
	way.packed(3, []uint64{2, 4})
	way.packed(8, deltas([]int64{4, 5, 6, 7, 4}))
	var wgroup pbw
	wgroup.bytes(3, way.b)
	var ways pbw
	ways.bytes(1, st.b)
	ways.bytes(2, wgroup.b)

	out := pbfBlob("OSMHeader", headerBlock("OsmSchema-V0.6", "DenseNodes"), true)
	out = append(out, pbfBlob("OSMData", nodes.b, true)...)
	return append(out, pbfBlob("OSMData", ways.b, false)...)
}

func TestWriteAddresses(t *testing.T) {
	path := filepath.Join(t.TempDir(), "x.osm.pbf")
	if err := os.WriteFile(path, addressExtract(), 0o644); err != nil {
		t.Fatal(err)
	}
	var out strings.Builder
	if err := WriteAddresses(path, &out); err != nil {
		t.Fatal(err)
	}
	want := []string{
		"a\t26.000000\t58.000000\t5\t\tRiia maantee\t\tTartu\tVara",
		"p\t26.100000\t58.100000\tvillage\tKodu\t123",
		"p\t27.000000\t58.300000\tvillage\tKodu\t",
		"a\t27.010000\t58.310000\t5\t\tRiia maantee\t\t\t",
	}
	// Way: nodes 4-7 average to 27.010000, 58.310000.
	got := strings.Split(strings.TrimSuffix(out.String(), "\n"), "\n")
	if len(got) != len(want) {
		t.Fatalf("got %q", got)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("line %d: got %q want %q", i, got[i], want[i])
		}
	}
}
