package zim

import (
	"bufio"
	"crypto/md5"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"os"
	"sort"
	"strings"

	"github.com/klauspost/compress/zstd"
)

// clusterTarget is how much content goes into one cluster before the next
// one starts: big enough for zstd to find repeats, small enough that
// reading one page does not decompress much more than that page.
const clusterTarget = 1 << 20

const (
	clusterStored = 1 // uncompressed
	clusterZstd   = 5
)

// Metadata names the reader and Kiwix tools expect in the M namespace.
const (
	textMIME         = "text/plain;charset=utf-8"
	illustrationName = "Illustration_48x48@1"
	listingPath      = "listing/titleOrdered/v1"
)

// Writer builds a ZIM 6.1 archive: content in C, metadata in M, the main
// page pointer in W and the front-article list in X. Entries are collected
// in memory and written by Close, to <path>.part first, so a failed build
// never leaves a half-written archive behind. The same entries always give
// the same bytes: the UUID comes from the content and there are no dates.
type Writer struct {
	path, part string
	f          *os.File
	items      []*item
	seen       map[string]bool
	meta       map[string]string
	icon       []byte
	main       string
	done       bool
}

type item struct {
	ns            byte
	path, title   string
	mime          string
	data          []byte
	redirect      bool
	targetNS      byte
	target        string
	targetIndex   uint32
	cluster, blob uint32
}

// Create starts a new archive at path, replacing any file there on Close.
func Create(path string) (*Writer, error) {
	part := path + ".part"
	f, err := os.Create(part)
	if err != nil {
		return nil, err
	}
	return &Writer{path: path, part: part, f: f, seen: map[string]bool{}, meta: map[string]string{}}, nil
}

// Add stores data as the content entry at path. An empty title means the
// entry has none (it then shows under its path). HTML entries are the
// archive's front articles, the ones title search finds. data is kept until
// Close and must not be changed meanwhile.
func (w *Writer) Add(path, title, mime string, data []byte) error {
	if mime == "" {
		return fmt.Errorf("%s: no MIME type", path)
	}
	return w.add(&item{ns: 'C', path: path, title: title, mime: mime, data: data})
}

// AddRedirect makes path in the content namespace point at the entry at
// target. The target must exist by Close.
func (w *Writer) AddRedirect(path, title, target string) error {
	return w.add(&item{ns: 'C', path: path, title: title, redirect: true, targetNS: 'C', target: target})
}

func (w *Writer) add(it *item) error {
	if w.done {
		return errors.New("zim writer is closed")
	}
	if it.path == "" || strings.ContainsRune(it.path, 0) || strings.ContainsRune(it.title, 0) {
		return fmt.Errorf("bad entry path %q", it.path)
	}
	key := string(it.ns) + it.path
	if w.seen[key] {
		return fmt.Errorf("%s: added twice", it.path)
	}
	w.seen[key] = true
	w.items = append(w.items, it)
	return nil
}

// SetMetadata sets a text value in the M namespace, such as "Title",
// "Language" or "Description".
func (w *Writer) SetMetadata(name, value string) { w.meta[name] = value }

// SetIllustration sets the archive's 48x48 PNG icon.
func (w *Writer) SetIllustration(png []byte) { w.icon = png }

// SetMainPage names the content entry the archive opens on.
func (w *Writer) SetMainPage(path string) { w.main = path }

// Abort drops the unfinished archive and its .part file.
func (w *Writer) Abort() {
	if w.done {
		return
	}
	w.done = true
	w.f.Close()
	os.Remove(w.part)
}

// Close writes the archive and renames it into place. On any error the
// .part file is removed.
func (w *Writer) Close() error {
	if w.done {
		return errors.New("zim writer is closed")
	}
	err := w.finish()
	w.done = true
	if cerr := w.f.Close(); err == nil {
		err = cerr
	}
	if err == nil {
		err = os.Rename(w.part, w.path)
	}
	if err != nil {
		os.Remove(w.part)
	}
	return err
}

func (w *Writer) finish() error {
	items := append([]*item(nil), w.items...)
	for name, v := range w.meta {
		if name == "" || strings.ContainsRune(name, 0) {
			return fmt.Errorf("bad metadata name %q", name)
		}
		items = append(items, &item{ns: 'M', path: name, mime: textMIME, data: []byte(v)})
	}
	if w.icon != nil {
		items = append(items, &item{ns: 'M', path: illustrationName, mime: "image/png", data: w.icon})
	}
	if w.main != "" {
		items = append(items, &item{ns: 'W', path: "mainPage", redirect: true, targetNS: 'C', target: w.main})
	}
	listing := &item{ns: 'X', path: listingPath, mime: "application/octet-stream"}
	items = append(items, listing)

	less := func(a, b *item) bool {
		if a.ns != b.ns {
			return a.ns < b.ns
		}
		return a.path < b.path
	}
	sort.Slice(items, func(i, j int) bool { return less(items[i], items[j]) })

	byKey := make(map[string]uint32, len(items))
	for i, it := range items {
		byKey[string(it.ns)+it.path] = uint32(i)
	}
	for _, it := range items {
		if !it.redirect {
			continue
		}
		i, ok := byKey[string(it.targetNS)+it.target]
		if !ok {
			return fmt.Errorf("%s: redirects to %s, which is not in the archive", it.path, it.target)
		}
		it.targetIndex = i
	}
	mainIndex := uint32(noEntry)
	if w.main != "" {
		i, ok := byKey["C"+w.main]
		if !ok {
			return fmt.Errorf("main page %s is not in the archive", w.main)
		}
		mainIndex = i
	}

	// Front articles: the HTML pages, by title.
	var front []uint32
	for i, it := range items {
		if it.ns == 'C' && !it.redirect && it.mime == "text/html" {
			front = append(front, uint32(i))
		}
	}
	sort.SliceStable(front, func(i, j int) bool { return items[front[i]].sortTitle() < items[front[j]].sortTitle() })
	for _, i := range front {
		listing.data = le.AppendUint32(listing.data, i)
	}

	mimes, mimeIndex := mimeTable(items)
	clusters, err := packClusters(items)
	if err != nil {
		return err
	}

	// Layout: header, MIME list, path pointers, title pointers, dirents,
	// cluster pointers, clusters, checksum.
	var mimeList []byte
	for _, m := range mimes {
		mimeList = append(append(mimeList, m...), 0)
	}
	mimeList = append(mimeList, 0)
	n := uint64(len(items))
	pathPtr := uint64(headerSize) + uint64(len(mimeList))
	titlePtr := pathPtr + 8*n
	pos := titlePtr + 4*n
	dirents := make([][]byte, len(items))
	pathList := make([]byte, 0, 8*len(items))
	for i, it := range items {
		dirents[i] = it.dirent(mimeIndex)
		pathList = le.AppendUint64(pathList, pos)
		pos += uint64(len(dirents[i]))
	}
	byTitle := make([]int, len(items))
	for i := range byTitle {
		byTitle[i] = i
	}
	sort.SliceStable(byTitle, func(i, j int) bool {
		a, b := items[byTitle[i]], items[byTitle[j]]
		if a.ns != b.ns {
			return a.ns < b.ns
		}
		return a.sortTitle() < b.sortTitle()
	})
	titleList := make([]byte, 0, 4*len(items))
	for _, i := range byTitle {
		titleList = le.AppendUint32(titleList, uint32(i))
	}
	clusterPtr := pos
	pos += 8 * uint64(len(clusters))
	clusterList := make([]byte, 0, 8*len(clusters))
	for _, c := range clusters {
		clusterList = le.AppendUint64(clusterList, pos)
		pos += uint64(len(c))
	}
	checksumPos := pos

	// The UUID is a hash of what the archive says, so it is the same on
	// every build and differs when any page does.
	sum := sha256.New()
	for _, it := range items {
		fmt.Fprintf(sum, "%c\x00%s\x00%s\x00%s\x00%d\x00%d\x00", it.ns, it.path, it.title, it.mime, len(it.data), it.targetIndex)
		sum.Write(it.data)
	}
	var uuid [16]byte
	copy(uuid[:], sum.Sum(nil))

	var h [headerSize]byte
	le.PutUint32(h[0:], magic)
	le.PutUint16(h[4:], 6)
	le.PutUint16(h[6:], 1)
	copy(h[8:], uuid[:])
	le.PutUint32(h[24:], uint32(n))
	le.PutUint32(h[28:], uint32(len(clusters)))
	le.PutUint64(h[32:], pathPtr)
	le.PutUint64(h[40:], titlePtr)
	le.PutUint64(h[48:], clusterPtr)
	le.PutUint64(h[56:], headerSize)
	le.PutUint32(h[64:], mainIndex)
	le.PutUint32(h[68:], noEntry)
	le.PutUint64(h[72:], checksumPos)

	hash := md5.New()
	bw := bufio.NewWriterSize(io.MultiWriter(w.f, hash), 1<<20)
	for _, part := range [][]byte{h[:], mimeList, pathList, titleList} {
		bw.Write(part)
	}
	for _, d := range dirents {
		bw.Write(d)
	}
	bw.Write(clusterList)
	for _, c := range clusters {
		bw.Write(c)
	}
	if err := bw.Flush(); err != nil {
		return err
	}
	if _, err := w.f.Write(hash.Sum(nil)); err != nil {
		return err
	}
	return w.f.Sync()
}

// sortTitle is the title the entry sorts by: its path when it has none.
func (it *item) sortTitle() string {
	if it.title == "" {
		return it.path
	}
	return it.title
}

// dirent is the directory entry: MIME (or the redirect marker), parameter
// length, namespace, revision, the target, then path and title. A title
// equal to the path is left out, as the format allows.
func (it *item) dirent(mimeIndex map[string]uint16) []byte {
	d := make([]byte, 8, 24+len(it.path)+len(it.title))
	d[3] = it.ns
	if it.redirect {
		le.PutUint16(d, redirectMime)
		d = le.AppendUint32(d, it.targetIndex)
	} else {
		le.PutUint16(d, mimeIndex[it.mime])
		d = le.AppendUint32(d, it.cluster)
		d = le.AppendUint32(d, it.blob)
	}
	d = append(append(d, it.path...), 0)
	if it.title != it.path {
		d = append(d, it.title...)
	}
	return append(d, 0)
}

func mimeTable(items []*item) ([]string, map[string]uint16) {
	set := map[string]bool{}
	for _, it := range items {
		if !it.redirect {
			set[it.mime] = true
		}
	}
	mimes := make([]string, 0, len(set))
	for m := range set {
		mimes = append(mimes, m)
	}
	sort.Strings(mimes)
	index := make(map[string]uint16, len(mimes))
	for i, m := range mimes {
		index[m] = uint16(i)
	}
	return mimes, index
}

// compressible says whether a MIME type is worth compressing: text and the
// text-like application types. Images are already compressed.
func compressible(mime string) bool {
	switch {
	case strings.HasPrefix(mime, "text/"):
		return true
	case mime == "application/json", mime == "application/javascript", mime == "image/svg+xml", mime == "application/xml":
		return true
	}
	return false
}

// packClusters assigns every entry with content a cluster and blob number
// and returns the clusters ready to write. Entries are grouped by MIME type
// (and compressed ones before stored ones) so similar text sits together,
// then cut into clusters of about clusterTarget bytes.
func packClusters(items []*item) ([][]byte, error) {
	var order []*item
	for _, it := range items {
		if !it.redirect {
			order = append(order, it)
		}
	}
	sort.SliceStable(order, func(i, j int) bool {
		a, b := order[i], order[j]
		if ca, cb := compressible(a.mime), compressible(b.mime); ca != cb {
			return ca
		}
		return a.mime < b.mime
	})
	enc, err := zstd.NewWriter(nil, zstd.WithEncoderLevel(zstd.SpeedBetterCompression), zstd.WithEncoderConcurrency(1))
	if err != nil {
		return nil, err
	}
	defer enc.Close()

	var clusters [][]byte
	for start := 0; start < len(order); {
		packed := compressible(order[start].mime)
		end, size := start, 0
		for end < len(order) && compressible(order[end].mime) == packed && (end == start || size < clusterTarget) {
			size += len(order[end].data)
			end++
		}
		group := order[start:end]
		if uint64(size)+4*uint64(len(group)+1) > 1<<32-1 {
			return nil, errors.New("a cluster is larger than 4 GiB")
		}
		body := make([]byte, 0, size+4*(len(group)+1))
		off := uint32(4 * (len(group) + 1))
		for i, it := range group {
			it.cluster, it.blob = uint32(len(clusters)), uint32(i)
			body = le.AppendUint32(body, off)
			off += uint32(len(it.data))
		}
		body = le.AppendUint32(body, off)
		for _, it := range group {
			body = append(body, it.data...)
		}
		if packed {
			clusters = append(clusters, append([]byte{clusterZstd}, enc.EncodeAll(body, nil)...))
		} else {
			clusters = append(clusters, append([]byte{clusterStored}, body...))
		}
		start = end
	}
	return clusters, nil
}
