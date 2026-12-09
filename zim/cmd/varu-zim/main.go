// Command varu-zim packs a folder into a ZIM archive: how Varu's own
// handbooks are built. Every file under the folder becomes a content entry
// at its slash-separated path, HTML pages take their title from <title> and
// are the archive's front articles.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"html"
	"io/fs"
	"log"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/renereose/varu/zim"
)

var mimes = map[string]string{
	".html": "text/html",
	".css":  "text/css",
	".js":   "application/javascript",
	".json": "application/json",
	".svg":  "image/svg+xml",
	".png":  "image/png",
	".webp": "image/webp",
	".jpg":  "image/jpeg",
	".jpeg": "image/jpeg",
	".txt":  "text/plain",
}

var titleRE = regexp.MustCompile(`(?is)<title[^>]*>(.*?)</title>`)

func main() {
	log.SetFlags(0)
	in := flag.String("in", "", "folder to pack")
	out := flag.String("out", "", "ZIM file to write")
	main := flag.String("main", "", "path of the main page inside the folder, such as index.html")
	meta := flag.String("meta", "", "JSON file of metadata names to text values")
	icon := flag.String("illustration", "", "48x48 PNG for the archive's icon")
	flag.Parse()
	if *in == "" || *out == "" || *main == "" {
		flag.Usage()
		os.Exit(2)
	}
	if err := run(*in, *out, *main, *meta, *icon); err != nil {
		log.Fatal(err)
	}
}

func run(in, out, main, meta, icon string) error {
	w, err := zim.Create(out)
	if err != nil {
		return err
	}
	err = build(w, in, main, meta, icon)
	if err != nil {
		w.Abort()
		return err
	}
	return w.Close()
}

func build(w *zim.Writer, in, main, meta, icon string) error {
	err := filepath.WalkDir(in, func(p string, d fs.DirEntry, err error) error {
		if err != nil || !d.Type().IsRegular() {
			return err
		}
		rel, err := filepath.Rel(in, p)
		if err != nil {
			return err
		}
		rel = filepath.ToSlash(rel)
		mime, ok := mimes[strings.ToLower(path.Ext(rel))]
		if !ok {
			return fmt.Errorf("%s: no MIME type known for this extension", rel)
		}
		data, err := os.ReadFile(p)
		if err != nil {
			return err
		}
		title := ""
		if mime == "text/html" {
			title = pageTitle(data)
		}
		return w.Add(rel, title, mime, data)
	})
	if err != nil {
		return err
	}
	w.SetMainPage(main)
	if meta != "" {
		raw, err := os.ReadFile(meta)
		if err != nil {
			return err
		}
		var values map[string]string
		if err := json.Unmarshal(raw, &values); err != nil {
			return fmt.Errorf("%s: %w", meta, err)
		}
		for name, v := range values {
			w.SetMetadata(name, v)
		}
	}
	if icon != "" {
		png, err := os.ReadFile(icon)
		if err != nil {
			return err
		}
		w.SetIllustration(png)
	}
	return nil
}

// pageTitle is the text of an HTML page's <title>, with entities decoded and
// runs of white space collapsed; "" when it has none.
func pageTitle(page []byte) string {
	m := titleRE.FindSubmatch(page)
	if m == nil {
		return ""
	}
	return strings.Join(strings.Fields(html.UnescapeString(string(m[1]))), " ")
}
