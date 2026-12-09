package main

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/renereose/varu/zim"
)

func TestPageTitle(t *testing.T) {
	for in, want := range map[string]string{
		"<html><head><title>Clean &amp; safe\n water</title></head>": "Clean & safe water",
		"<TITLE lang=en>Vesi</TITLE>":                                "Vesi",
		"<p>no title</p>":                                            "",
	} {
		if got := pageTitle([]byte(in)); got != want {
			t.Errorf("pageTitle(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestRun(t *testing.T) {
	dir := t.TempDir()
	src := filepath.Join(dir, "src")
	os.MkdirAll(filepath.Join(src, "en"), 0o755)
	os.WriteFile(filepath.Join(src, "index.html"), []byte("<title>Shelf</title>hello"), 0o644)
	os.WriteFile(filepath.Join(src, "en", "1.html"), []byte("<title>Water &amp; air</title>"), 0o644)
	os.WriteFile(filepath.Join(src, "book.css"), []byte("p{}"), 0o644)
	meta := filepath.Join(dir, "meta.json")
	os.WriteFile(meta, []byte(`{"Title":"Books","Language":"eng"}`), 0o644)
	out := filepath.Join(dir, "x.zim")
	if err := run(src, out, "index.html", meta, ""); err != nil {
		t.Fatal(err)
	}
	a, err := zim.Open(out)
	if err != nil {
		t.Fatal(err)
	}
	defer a.Close()
	if e, err := a.Find('C', "en/1.html"); err != nil || e.Title != "Water & air" {
		t.Fatalf("%+v %v", e, err)
	}
	if a.Metadata("Language") != "eng" {
		t.Fatal("metadata missing")
	}

	// An unknown extension fails and leaves nothing behind.
	os.WriteFile(filepath.Join(src, "doc.pdf"), []byte("%PDF"), 0o644)
	os.Remove(out)
	if err := run(src, out, "index.html", "", ""); err == nil {
		t.Fatal("pdf accepted")
	}
	for _, p := range []string{out, out + ".part"} {
		if _, err := os.Stat(p); !os.IsNotExist(err) {
			t.Fatalf("%s left behind", p)
		}
	}
}
