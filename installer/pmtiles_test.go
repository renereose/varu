package main

import (
	"bytes"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/renereose/varu/pmtiles"
)

// writeArchive makes a small source map: every tile of zooms 0-2, plus a
// 6x6 block of street-level tiles around Tartu. Each tile's data is its zxy.
func writeArchive(t *testing.T, path string) map[uint64]string {
	tiles := map[uint64]string{}
	add := func(z uint8, x, y uint32) {
		id := pmtiles.ZxyToID(z, x, y)
		tiles[id] = fmt.Sprintf("%d/%d/%d", z, x, y)
	}
	for z := uint8(0); z <= 2; z++ {
		for x := uint32(0); x < 1<<z; x++ {
			for y := uint32(0); y < 1<<z; y++ {
				add(z, x, y)
			}
		}
	}
	x0, y0 := lonToX(26.72, 14), latToY(58.38, 14)
	for x := x0 - 3; x < x0+3; x++ {
		for y := y0 - 3; y < y0+3; y++ {
			add(14, x, y)
		}
	}
	writeTiles(t, path, tiles, pmtiles.Header{
		MinLonE7: 213000000, MinLatE7: 574500000, MaxLonE7: 283000000, MaxLatE7: 599000000, MaxZoom: 14})
	return tiles
}

// writeTiles writes tiles (id to data) as an archive with the header's
// bounds and zooms.
func writeTiles(t *testing.T, path string, tiles map[uint64]string, h pmtiles.Header) {
	var ids []uint64
	for id := range tiles {
		ids = append(ids, id)
	}
	slices.Sort(ids)
	var data bytes.Buffer
	var entries []pmtiles.Entry
	for _, id := range ids {
		entries = append(entries, pmtiles.Entry{TileID: id, Offset: uint64(data.Len()), Length: uint32(len(tiles[id])), RunLength: 1})
		data.WriteString(tiles[id])
	}
	root, leaves := pmtiles.BuildDirs(entries)
	meta := pmtiles.EncodeDir(nil) // any gzip blob will do
	h.InternalComp, h.TileComp, h.TileType = pmtiles.Gzip, 1, 1
	h.RootOffset, h.RootLength = pmtiles.HeaderLen, uint64(len(root))
	h.MetaOffset, h.MetaLength = h.RootOffset+h.RootLength, uint64(len(meta))
	h.LeafOffset, h.LeafLength = h.MetaOffset+h.MetaLength, uint64(len(leaves))
	h.DataOffset, h.DataLength = h.LeafOffset+h.LeafLength, uint64(data.Len())
	out := append(append(append(append(h.Bytes(), root...), meta...), leaves...), data.Bytes()...)
	if err := os.WriteFile(path, out, 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestCut(t *testing.T) {
	dir := t.TempDir()
	tiles := writeArchive(t, filepath.Join(dir, "src.pmtiles"))
	srv := httptest.NewServer(http.FileServer(http.Dir(dir)))
	defer srv.Close()

	src, err := openArchive(srv.Client(), srv.URL+"/src.pmtiles")
	if err != nil {
		t.Fatal(err)
	}
	if len(src.Entries) != len(tiles) {
		t.Fatalf("read %d entries, want %d", len(src.Entries), len(tiles))
	}
	// A box one tile wide around the centre of the street-level block.
	cut := src.planCut(areaAround(58.38, 26.72, 1))
	var fetched int64
	if err := cut.write(filepath.Join(dir, "out.pmtiles"), 58.38, 26.72, func(n int64) { fetched += n }); err != nil {
		t.Fatal(err)
	}
	if uint64(fetched) != cut.Download {
		t.Errorf("fetched %d bytes, planned %d", fetched, cut.Download)
	}

	out, err := openArchive(srv.Client(), srv.URL+"/out.pmtiles")
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := os.ReadFile(filepath.Join(dir, "out.pmtiles"))
	street := 0
	for _, e := range out.Entries {
		z, _, _ := pmtiles.IDToZxy(e.TileID)
		got := string(raw[out.Header.DataOffset+e.Offset:][:e.Length])
		if got != tiles[e.TileID] {
			t.Errorf("tile %d holds %q, want %q", e.TileID, got, tiles[e.TileID])
		}
		if z == 14 {
			street++
		}
	}
	if overview := 1 + 4 + 16; len(out.Entries)-street != overview {
		t.Errorf("kept %d overview tiles, want all %d", len(out.Entries)-street, overview)
	}
	if street == 0 || street >= 36 {
		t.Errorf("kept %d of 36 street tiles; the cut should keep some, not all", street)
	}
}

// Two countries' maps become one: the tiles of both in tile order, the
// first's tile where both have one, bounds and zooms of both.
func TestMergedMap(t *testing.T) {
	dir := t.TempDir()
	a := writeArchive(t, filepath.Join(dir, "a.pmtiles")) // zooms 0-2 and Tartu at 14
	b := map[uint64]string{}
	add := func(z uint8, x, y uint32) { b[pmtiles.ZxyToID(z, x, y)] = fmt.Sprintf("b%d/%d/%d", z, x, y) }
	add(0, 0, 0) // also in a
	add(2, 2, 1) // also in a
	add(5, lonToX(24.1, 5), latToY(56.95, 5))
	rx, ry := lonToX(24.1, 14), latToY(56.95, 14)
	for x := rx - 2; x < rx+2; x++ {
		for y := ry - 2; y < ry+2; y++ {
			add(14, x, y)
		}
	}
	writeTiles(t, filepath.Join(dir, "b.pmtiles"), b, pmtiles.Header{
		MinLonE7: 209000000, MinLatE7: 556000000, MaxLonE7: 283000000, MaxLatE7: 581000000, MinZoom: 0, MaxZoom: 14})

	srv := httptest.NewServer(http.FileServer(http.Dir(dir)))
	defer srv.Close()
	open := func(name string) *Archive {
		arch, err := openArchive(srv.Client(), srv.URL+"/"+name)
		if err != nil {
			t.Fatal(err)
		}
		return arch
	}
	srcA, srcB := open("a.pmtiles"), open("b.pmtiles")

	for _, c := range []struct {
		name string
		cuts []*Cut
	}{
		{"whole", []*Cut{srcA.planAll(), srcB.planAll()}},
		// Riga is far from the box around Tartu: only its overview zooms come.
		{"cut", []*Cut{srcA.planCut(areaAround(58.38, 26.72, 1)), srcB.planCut(areaAround(58.38, 26.72, 1))}},
	} {
		out := filepath.Join(dir, c.name+".pmtiles")
		var fetched, planned int64
		for _, cut := range c.cuts {
			planned += int64(cut.Download)
		}
		if err := writeCuts(out, c.cuts, 58.38, 26.72, func(n int64) { fetched += n }); err != nil {
			t.Fatal(err)
		}
		if fetched != planned {
			t.Errorf("%s: fetched %d bytes, planned %d", c.name, fetched, planned)
		}
		merged := open(c.name + ".pmtiles")
		raw, _ := os.ReadFile(out)
		got := map[uint64]string{}
		var last uint64
		for i, e := range merged.Entries {
			if i > 0 && e.TileID <= last {
				t.Fatalf("%s: entries out of order at %d", c.name, e.TileID)
			}
			last = e.TileID + uint64(e.RunLength) - 1
			for k := uint64(0); k < uint64(e.RunLength); k++ {
				got[e.TileID+k] = string(raw[merged.Header.DataOffset+e.Offset:][:e.Length])
			}
		}
		for id, data := range a {
			z, x, y := pmtiles.IDToZxy(id)
			have, ok := got[id]
			if (!ok && (c.name == "whole" || z <= overviewZoom)) || (ok && have != data) {
				t.Errorf("%s: tile %d/%d/%d holds %q, want the first map's %q", c.name, z, x, y, have, data)
			}
		}
		for id, data := range b {
			z, _, _ := pmtiles.IDToZxy(id)
			_, inA := a[id]
			switch {
			case inA:
			case z == 14 && c.name == "cut":
				if _, ok := got[id]; ok {
					t.Errorf("%s: a street tile of the far country was kept", c.name)
				}
			case got[id] != data:
				t.Errorf("%s: second map's tile %d holds %q, want %q", c.name, id, got[id], data)
			}
		}
		h := merged.Header
		if h.MinLonE7 != 209000000 || h.MinLatE7 != 556000000 || h.MaxLonE7 != 283000000 || h.MaxLatE7 != 599000000 ||
			h.MinZoom != 0 || h.MaxZoom != 14 {
			t.Errorf("%s: bounds/zooms %d %d %d %d, zoom %d-%d", c.name, h.MinLonE7, h.MinLatE7, h.MaxLonE7, h.MaxLatE7, h.MinZoom, h.MaxZoom)
		}
		if h.CenterLonE7 != 267200000 || h.CenterLatE7 != 583800000 {
			t.Errorf("%s: centre %d,%d", c.name, h.CenterLonE7, h.CenterLatE7)
		}
		if h.Addressed != uint64(len(got)) {
			t.Errorf("%s: header addresses %d tiles, found %d", c.name, h.Addressed, len(got))
		}
	}
}

// With VARU_PMTILES=path/to/real.pmtiles, check the reader against a real
// Protomaps extract: every tile must land inside the file's own bounds.
func TestRealArchive(t *testing.T) {
	path := os.Getenv("VARU_PMTILES")
	if path == "" {
		t.Skip("set VARU_PMTILES to check a real map file")
	}
	a, err := openArchive(httpClient(), "file://"+filepath.ToSlash(path))
	if err != nil {
		t.Fatal(err)
	}
	h := a.Header
	z := h.MaxZoom
	x0, x1 := lonToX(float64(h.MinLonE7)/1e7, z), lonToX(float64(h.MaxLonE7)/1e7, z)
	y0, y1 := latToY(float64(h.MaxLatE7)/1e7, z), latToY(float64(h.MinLatE7)/1e7, z)
	var addressed uint64
	for _, e := range a.Entries {
		addressed += uint64(e.RunLength)
		tz, x, y := pmtiles.IDToZxy(e.TileID)
		if tz == z && (x < x0-1 || x > x1+1 || y < y0-1 || y > y1+1) {
			t.Fatalf("tile %d/%d/%d is outside the file's bounds", tz, x, y)
		}
	}
	if addressed != h.Addressed {
		t.Fatalf("addressed %d tiles, header says %d", addressed, h.Addressed)
	}

	// Cut 1 km around the file's centre: fewer street tiles, all overview tiles.
	lat, lon := float64(h.CenterLatE7)/1e7, float64(h.CenterLonE7)/1e7
	out := filepath.Join(t.TempDir(), "cut.pmtiles")
	if keep := os.Getenv("VARU_CUT_OUT"); keep != "" {
		out = keep // to check with `pmtiles verify`
	}
	if err := a.planCut(areaAround(lat, lon, 1)).write(out, lat, lon, func(int64) {}); err != nil {
		t.Fatal(err)
	}
	cut, err := openArchive(httpClient(), "file://"+filepath.ToSlash(out))
	if err != nil {
		t.Fatal(err)
	}
	if len(cut.Entries) == 0 || len(cut.Entries) >= len(a.Entries) {
		t.Fatalf("cut kept %d of %d entries", len(cut.Entries), len(a.Entries))
	}
	t.Logf("1 km cut kept %d of %d entries", len(cut.Entries), len(a.Entries))
}
