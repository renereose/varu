package router

// Addresses and named places from an OpenStreetMap extract, as the tab
// separated lines the map-search builder reads:
//
//	a  lon lat housenumber housename street place city municipality
//	p  lon lat place-kind name population

import (
	"bufio"
	"io"
	"os"
	"slices"
	"strconv"
)

var addrPlaces = map[string]bool{
	"city": true, "town": true, "village": true, "hamlet": true, "suburb": true,
	"quarter": true, "neighbourhood": true, "isolated_dwelling": true,
	"locality": true, "farm": true,
}

var addrMunicipalityKeys = []string{
	"addr:municipality", "addr:district", "addr:county", "addr:parish", "addr:subdistrict",
}

// addrWriter formats the output lines.
type addrWriter struct {
	w   *bufio.Writer
	buf []byte
}

// field appends a tab and v, with tabs and line breaks turned into spaces.
func (a *addrWriter) field(v string) {
	a.buf = append(a.buf, '\t')
	for i := 0; i < len(v); i++ {
		c := v[i]
		if c == '\t' || c == '\n' || c == '\r' {
			c = ' '
		}
		a.buf = append(a.buf, c)
	}
}

// line writes one line; lon and lat are in 1e-7 degrees (as sums over n
// positions for a way).
func (a *addrWriter) line(kind string, lon, lat int64, n int64, fields ...string) error {
	a.buf = append(a.buf[:0], kind...)
	for _, v := range []int64{lon, lat} {
		a.buf = append(a.buf, '\t')
		a.buf = strconv.AppendFloat(a.buf, float64(v)/float64(n)/1e7, 'f', 6, 64)
	}
	for _, f := range fields {
		a.field(f)
	}
	a.buf = append(a.buf, '\n')
	_, err := a.w.Write(a.buf)
	return err
}

// address writes an address line for the object with these tags, if it has one.
func (a *addrWriter) address(lon, lat, n int64, tag func(string) string) error {
	number, name := tag("addr:housenumber"), tag("addr:housename")
	if number == "" && name == "" {
		return nil
	}
	street, place := tag("addr:street"), tag("addr:place")
	if street == "" && place == "" && name == "" {
		return nil
	}
	var muni string
	for _, k := range addrMunicipalityKeys {
		if muni = tag(k); muni != "" {
			break
		}
	}
	return a.line("a", lon, lat, n, number, name, street, place, tag("addr:city"), muni)
}

func addressed(tag func(string) string) bool {
	return tag("addr:housenumber") != "" || tag("addr:housename") != ""
}

// WriteAddresses reads the extract at path and writes its addresses (nodes
// and closed ways) and named places (nodes) to w. It reads the file three
// times: the addressed closed ways, then the nodes (writing the node lines
// and keeping the positions the ways need), then the ways again.
func WriteAddresses(path string, w io.Writer) error {
	pass := func(h pbfHandler) error {
		f, err := os.Open(path)
		if err != nil {
			return err
		}
		defer f.Close()
		_, err = readPBF(bufio.NewReaderSize(f, 1<<20), h)
		return err
	}
	out := &addrWriter{w: bufio.NewWriterSize(w, 1<<20)}

	var ids []int64 // nodes of the addressed closed ways
	err := pass(pbfHandler{way: func(_ int64, refs func() []int64, tag func(string) string) {
		if !addressed(tag) {
			return
		}
		if r := refs(); len(r) >= 4 && r[0] == r[len(r)-1] {
			ids = append(ids, r[:len(r)-1]...)
		}
	}})
	if err != nil {
		return err
	}
	slices.Sort(ids)
	ids = slices.Compact(ids)
	lats, lons := make([]int32, len(ids)), make([]int32, len(ids))
	have := make([]bool, len(ids))

	var werr error
	err = pass(pbfHandler{taggedNode: func(id int64, lat, lon int32, tag func(string) string) {
		if werr != nil {
			return
		}
		if len(ids) > 0 {
			if i, ok := slices.BinarySearch(ids, id); ok {
				lats[i], lons[i], have[i] = lat, lon, true
			}
		}
		werr = out.address(int64(lon), int64(lat), 1, tag)
		if p := tag("place"); werr == nil && addrPlaces[p] {
			if name := tag("name"); name != "" {
				pop := tag("population")
				if _, err := strconv.ParseInt(pop, 10, 64); err != nil {
					pop = ""
				}
				werr = out.line("p", int64(lon), int64(lat), 1, p, name, pop)
			}
		}
	}})
	if err == nil {
		err = werr
	}
	if err != nil {
		return err
	}

	if len(ids) > 0 {
		err = pass(pbfHandler{way: func(_ int64, refs func() []int64, tag func(string) string) {
			if werr != nil || !addressed(tag) {
				return
			}
			r := refs()
			if len(r) < 4 || r[0] != r[len(r)-1] {
				return
			}
			var lon, lat, n int64
			for _, id := range r[:len(r)-1] {
				if i, ok := slices.BinarySearch(ids, id); ok && have[i] {
					lon, lat, n = lon+int64(lons[i]), lat+int64(lats[i]), n+1
				}
			}
			if n > 0 {
				werr = out.address(lon, lat, n, tag)
			}
		}})
		if err == nil {
			err = werr
		}
		if err != nil {
			return err
		}
	}
	return out.w.Flush()
}
