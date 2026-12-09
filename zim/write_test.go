package zim

import (
	"bytes"
	"crypto/md5"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func page(title, body string) []byte {
	return []byte("<html><head><title>" + title + "</title></head><body>" + body + "</body></html>")
}

func md5Sum(b []byte) []byte { s := md5.Sum(b); return s[:] }

func readAll(t *testing.T, a *Archive, e Entry) []byte {
	t.Helper()
	r, err := a.Content(e)
	if err != nil {
		t.Fatalf("content of %s: %v", e.Path, err)
	}
	b, _ := io.ReadAll(r)
	return b
}

// writeSample builds a small archive with every kind of entry.
func writeSample(t *testing.T, path string) {
	t.Helper()
	w, err := Create(path)
	if err != nil {
		t.Fatal(err)
	}
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	must(w.Add("index.html", "Shelf", "text/html", page("Shelf", "<p>All the handbooks</p>")))
	must(w.Add("en/water/1.html", "Clean water", "text/html", page("Clean water", "<p>Boil drinking water for one minute.</p>")))
	must(w.Add("en/water/2.html", "Wells", "text/html", page("Wells", "<p>Dig away from latrines.</p>")))
	must(w.Add("book.css", "", "text/css", []byte("body{margin:0}")))
	must(w.Add("img/water/2-1.webp", "", "image/webp", []byte("RIFFwebp")))
	must(w.Add("img/water/logo.png", "", "image/png", []byte("\x89PNGdata")))
	must(w.AddRedirect("water", "Water", "en/water/1.html"))
	w.SetMetadata("Title", "Varu handbooks")
	w.SetMetadata("Language", "eng")
	w.SetIllustration([]byte("\x89PNGicon"))
	w.SetMainPage("index.html")
	must(w.Close())
}

func TestWriteRoundTrip(t *testing.T) {
	path := filepath.Join(t.TempDir(), "book.zim")
	writeSample(t, path)
	if _, err := os.Stat(path + ".part"); !os.IsNotExist(err) {
		t.Fatalf(".part file left behind: %v", err)
	}
	a, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer a.Close()
	if a.ContentNamespace() != 'C' {
		t.Fatalf("content namespace %c", a.ContentNamespace())
	}

	e, err := a.Find('C', "en/water/2.html")
	if err != nil || e.Title != "Wells" || a.MIME(e) != "text/html" || !strings.Contains(string(readAll(t, a, e)), "latrines") {
		t.Fatalf("page: %+v %v", e, err)
	}
	e, err = a.Find('C', "book.css")
	if err != nil || e.Title != "book.css" || a.MIME(e) != "text/css" || string(readAll(t, a, e)) != "body{margin:0}" {
		t.Fatalf("css: %+v %v", e, err)
	}
	for path, want := range map[string]string{"img/water/2-1.webp": "image/webp", "img/water/logo.png": "image/png"} {
		e, err = a.Find('C', path)
		if err != nil || a.MIME(e) != want {
			t.Fatalf("%s: %+v %v", path, e, err)
		}
		if b := readAll(t, a, e); !bytes.HasPrefix(b, []byte("RIFF")) && !bytes.HasPrefix(b, []byte("\x89PNG")) {
			t.Fatalf("%s content %q", path, b)
		}
	}

	if got := a.Metadata("Title"); got != "Varu handbooks" {
		t.Fatalf("Title = %q", got)
	}
	icon, err := a.Find('M', "Illustration_48x48@1")
	if err != nil || a.MIME(icon) != "image/png" || string(readAll(t, a, icon)) != "\x89PNGicon" {
		t.Fatalf("illustration: %+v %v", icon, err)
	}

	r, err := a.Find('C', "water")
	if err != nil || !r.IsRedirect() || r.Title != "Water" {
		t.Fatalf("redirect: %+v %v", r, err)
	}
	if r, err = a.Resolve(r); err != nil || r.Path != "en/water/1.html" {
		t.Fatalf("resolved: %+v %v", r, err)
	}

	m, err := a.MainPage()
	if err != nil || m.Path != "index.html" {
		t.Fatalf("main page: %+v %v", m, err)
	}
	w, err := a.Find('W', "mainPage")
	if err != nil || !w.IsRedirect() {
		t.Fatalf("W/mainPage: %+v %v", w, err)
	}
	if w, _ = a.Resolve(w); w.Path != "index.html" {
		t.Fatalf("W/mainPage resolves to %q", w.Path)
	}

	hits, err := a.Titles("well", 10)
	if err != nil || len(hits) != 1 || hits[0].Path != "en/water/2.html" {
		t.Fatalf("Titles(well) = %+v %v", hits, err)
	}
	hits, _ = a.Titles("", 10)
	if len(hits) != 3 { // the three HTML pages; stylesheet, images and redirect are not front articles
		t.Fatalf("front articles = %+v", hits)
	}

	// The listing is there and the archive checksum matches.
	if _, err := a.Find('X', "listing/titleOrdered/v1"); err != nil {
		t.Fatal(err)
	}
	raw, _ := os.ReadFile(path)
	sum := md5Sum(raw[:len(raw)-16])
	if !bytes.Equal(sum, raw[len(raw)-16:]) {
		t.Fatal("checksum does not match the archive")
	}
}

func TestWriteSearch(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "book.zim")
	writeSample(t, path)
	a, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer a.Close()
	idx := filepath.Join(dir, "book.search")
	if err := BuildIndex(a, idx, nil); err != nil {
		t.Fatal(err)
	}
	x, err := OpenIndex(idx, a)
	if err != nil {
		t.Fatal(err)
	}
	defer x.Close()
	hits, err := x.Search("latrines", 5)
	if err != nil || len(hits) != 1 || hits[0].Entry.Path != "en/water/2.html" {
		t.Fatalf("hits = %+v %v", hits, err)
	}
}

func TestWriteDeterministic(t *testing.T) {
	dir := t.TempDir()
	writeSample(t, filepath.Join(dir, "a.zim"))
	writeSample(t, filepath.Join(dir, "b.zim"))
	a, _ := os.ReadFile(filepath.Join(dir, "a.zim"))
	b, _ := os.ReadFile(filepath.Join(dir, "b.zim"))
	if len(a) == 0 || !bytes.Equal(a, b) {
		t.Fatal("two builds of the same input differ")
	}
}

func TestWriteManyClusters(t *testing.T) {
	path := filepath.Join(t.TempDir(), "big.zim")
	w, err := Create(path)
	if err != nil {
		t.Fatal(err)
	}
	// Text that does not compress to nothing, about 6 MiB in all, plus
	// stored images, so there are several clusters of both kinds.
	filler := func(i int) []byte {
		var b bytes.Buffer
		for b.Len() < 200<<10 {
			fmt.Fprintf(&b, "<p>page %d line %d %x</p>\n", i, b.Len(), uint32(i*2654435761)^uint32(b.Len()*40503))
		}
		return b.Bytes()
	}
	const pages = 30
	for i := 0; i < pages; i++ {
		if err := w.Add(fmt.Sprintf("p/%02d.html", i), fmt.Sprintf("Page %02d", i), "text/html", filler(i)); err != nil {
			t.Fatal(err)
		}
		if err := w.Add(fmt.Sprintf("i/%02d.webp", i), "", "image/webp", bytes.Repeat([]byte{byte(i)}, 100<<10)); err != nil {
			t.Fatal(err)
		}
	}
	w.SetMainPage("p/00.html")
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	a, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer a.Close()
	if a.clusters < 4 {
		t.Fatalf("only %d clusters", a.clusters)
	}
	for i := 0; i < pages; i++ {
		e, err := a.Find('C', fmt.Sprintf("p/%02d.html", i))
		if err != nil || !bytes.Equal(readAll(t, a, e), filler(i)) {
			t.Fatalf("page %d: %v", i, err)
		}
		e, err = a.Find('C', fmt.Sprintf("i/%02d.webp", i))
		if err != nil || !bytes.Equal(readAll(t, a, e), bytes.Repeat([]byte{byte(i)}, 100<<10)) {
			t.Fatalf("image %d: %v", i, err)
		}
	}
	hits, _ := a.Titles("Page 1", 20)
	if len(hits) != 10 {
		t.Fatalf("Titles(Page 1) = %d hits", len(hits))
	}
}

func TestWriteErrors(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "bad.zim")
	w, err := Create(path)
	if err != nil {
		t.Fatal(err)
	}
	w.Add("a.html", "", "text/html", []byte("x"))
	if err := w.Add("a.html", "", "text/html", nil); err == nil {
		t.Fatal("duplicate path accepted")
	}
	w.AddRedirect("r", "", "missing")
	if err := w.Close(); err == nil {
		t.Fatal("redirect to nothing accepted")
	}
	for _, name := range []string{"bad.zim", "bad.zim.part"} {
		if _, err := os.Stat(filepath.Join(dir, name)); !os.IsNotExist(err) {
			t.Fatalf("%s left behind after a failed write", name)
		}
	}

	w, _ = Create(path)
	w.Add("a.html", "", "text/html", []byte("x"))
	w.SetMainPage("nope.html")
	if err := w.Close(); err == nil {
		t.Fatal("missing main page accepted")
	}
	w, _ = Create(path)
	w.Abort()
	if _, err := os.Stat(path + ".part"); !os.IsNotExist(err) {
		t.Fatal("Abort left the .part file")
	}
}
