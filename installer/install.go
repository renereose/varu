package main

import (
	"archive/zip"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"hash"
	"io"
	"log"
	"math"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"
)

// Index is regions.json from the release (written by builder/release.py).
type Index struct {
	Schema   int      `json:"schema"`
	Release  string   `json:"release"`   // the release this index belongs to
	NeedsApp string   `json:"needs_app"` // the oldest app version that can use its content
	App      string   `json:"app"`       // the newest release that changed the app itself
	Regions  []Region `json:"regions"`
	Desktop  []Asset  `json:"desktop,omitempty"` // the Varu app for each system, for sticks
}

type Region struct {
	ID          string            `json:"id"`
	Name        map[string]string `json:"name"`
	CountryCode string            `json:"country_code"`
	Languages   []string          `json:"languages"`
	Bounds      []float64         `json:"bounds"` // west, south, east, north
	Center      []float64         `json:"center"` // lon, lat
	Bundle      Asset             `json:"bundle"`
	Map         *Asset            `json:"map,omitempty"`
	Routing     *Asset            `json:"routing,omitempty"` // road network for directions, whole country
	Places      *Asset            `json:"places,omitempty"`  // towns, streets and addresses for the map's search
	Pois        []PoiLayer        `json:"pois"`
	Library     []Book            `json:"library"`
}

// PoiLayer is a place category (water, shelters, hospitals ...). The
// bundle holds the whole country; the installer keeps what was chosen.
type PoiLayer struct {
	ID      string            `json:"id"`
	Label   map[string]string `json:"label"`
	Color   string            `json:"color"`
	Default bool              `json:"default"`
	Count   int               `json:"count"`
}

// Asset is a file attached to the release.
type Asset struct {
	Asset    string `json:"asset"`
	Size     int64  `json:"size"`
	SHA256   string `json:"sha256"`
	Path     string `json:"path,omitempty"`     // where it goes on the drive
	Unpacked int64  `json:"unpacked,omitempty"` // bundle only: size once extracted
}

// Book is a library archive: a Kiwix book downloaded straight from the
// mirrors, or one built by Varu whose url is "release:<file>", fetched from
// the release like an asset. Default books are small and offered ticked.
type Book struct {
	Name     string `json:"name"`
	Title    string `json:"title"`
	Language string `json:"language"`
	File     string `json:"file"`
	URL      string `json:"url"`
	Size     int64  `json:"size"`
	SHA256   string `json:"sha256"`
	Default  bool   `json:"default"`
	Search   *Asset `json:"search,omitempty"` // its search index, built with the release
}

// Item is one download in a plan.
type Item struct {
	Kind     string `json:"kind"` // app, map, routing, places, desktop or book
	Title    string `json:"title"`
	Size     int64  `json:"size"`
	Have     int64  `json:"have"` // bytes already on disk from an earlier run
	Cut      bool   `json:"cut"`  // map cut around home rather than downloaded whole
	url      string
	dest     string
	sha256   string
	cut      *Cut    // map only: cut around home instead of downloading the whole file
	merge    []*Cut  // map of several countries: their tiles written as one map, home's first
	lat, lon float64 // where a merged map opens
	extra    bool    // app of a country other than home: only its place layers and guide are taken
	region   string  // app only: the country it is
	source   string  // map only: what a cut or merged map is made from, kept in the manifest
}

// Problem stops an install; Warning does not. Codes are translated by the page.
type Problem struct {
	Code   string `json:"code"`
	Detail string `json:"detail,omitempty"`
}

type Plan struct {
	Items    []Item    `json:"items"`
	Needed   int64     `json:"needed"` // bytes still to be written to the target
	Free     int64     `json:"free"`
	FS       string    `json:"fs"`
	USB      bool      `json:"usb"`
	Problems []Problem `json:"problems"`
	Warnings []Problem `json:"warnings"`
	regions  []*Region // the countries chosen, home first
	req      Request
	release  string // the index's release, for the manifest
}

// mapSource identifies what the drive's map is made from: every country's map
// file, in order, and where and how far it is cut around home. "" for a
// map that is one whole country's file, which needs no signature.
func mapSource(sources []*Region, req Request) string {
	if len(sources) == 1 && !(req.RadiusKm > 0 && req.Home != nil) {
		return ""
	}
	h := sha256.New()
	for _, r := range sources {
		fmt.Fprintf(h, "%s\n", r.Map.SHA256)
	}
	if req.Home != nil {
		fmt.Fprintf(h, "%v,%v\n", req.Home.Lat, req.Home.Lon)
		if req.RadiusKm > 0 {
			fmt.Fprintf(h, "%v\n", req.RadiusKm)
		}
	}
	return hex.EncodeToString(h.Sum(nil))
}

// keptMap is the map item for a map already on the drive that was made from
// the same source: a plain item the install sees as there already, so the
// remote map is not read and the map not made again.
func keptMap(item Item, target string) (Item, bool) {
	if item.source == "" || item.source != driveMapSource(target) {
		return item, false
	}
	info, err := os.Stat(item.dest)
	if err != nil || !info.Mode().IsRegular() {
		return item, false
	}
	item.Size, item.Cut, item.url, item.sha256 = info.Size(), false, "", ""
	return item, true
}

// driveMapSource is the signature of the map on a drive, "" when unknown.
func driveMapSource(dir string) string {
	raw, err := os.ReadFile(filepath.Join(dir, "manifest.json"))
	if err != nil {
		return ""
	}
	var m struct {
		MapSource string `json:"map_source"`
	}
	_ = json.Unmarshal(raw, &m)
	return m.MapSource
}

// extraBundleKeep is what another country's bundle adds to a drive: its place
// layers and its guide, a few MB at most.
const extraBundleKeep = 4 << 20

const fat32Max = 1<<32 - 1

// makePlan works out what an install needs. open reads a remote map's
// directories, which a radius cut needs to know its size.
func makePlan(index *Index, req Request, volumeRoot bool, open func(string) (*Archive, error)) Plan {
	plan := Plan{USB: volumeRoot, Problems: []Problem{}, Warnings: []Problem{}, Items: []Item{}, req: req}
	problem := func(code, detail string) { plan.Problems = append(plan.Problems, Problem{code, detail}) }

	if index.Schema != 1 {
		problem("tooOld", "")
		return plan
	}
	regions, missing := chosenRegions(index, &req)
	if missing != "" {
		problem("region", missing)
		return plan
	}
	plan.regions, plan.req, plan.release = regions, req, index.Release
	region := regions[0]

	if info, err := os.Stat(req.Target); err == nil {
		if !info.IsDir() {
			problem("notFolder", req.Target)
		} else if !volumeRoot && hasForeignFiles(req.Target) {
			// A folder full of someone's files is not a place to unpack into.
			problem("notEmpty", req.Target)
		}
	}

	for i, r := range regions {
		if strings.ContainsAny(r.ID, `/\`) {
			problem("bad", r.ID)
		}
		bundleName := "varu-" + r.Bundle.SHA256
		if len(bundleName) > 21 {
			bundleName = bundleName[:21]
		}
		plan.Items = append(plan.Items, Item{
			Kind: "app", Title: r.Bundle.Asset, Size: r.Bundle.Size,
			url: base(r.Bundle.Asset), sha256: r.Bundle.SHA256,
			dest: filepath.Join(os.TempDir(), bundleName+".zip"), extra: i > 0, region: r.ID,
		})
	}
	if req.RadiusKm > 0 && req.Home == nil {
		problem("home", "")
	}
	if h := req.Home; h != nil {
		outside := true
		for _, r := range regions {
			if len(r.Bounds) != 4 || r.contains(h) {
				outside = false
			}
		}
		if outside {
			plan.Warnings = append(plan.Warnings, Problem{"outside", ""})
		}
	}
	var sources []*Region // the countries that have a map
	for _, r := range regions {
		if r.Map != nil {
			sources = append(sources, r)
		}
	}
	cutting := req.RadiusKm > 0 && req.Home != nil
	if len(sources) == 1 {
		m := sources[0].Map
		if !safeRel(m.Path) {
			problem("bad", m.Path)
		}
		item := assetItem("map", m, req.Target)
		if cutting {
			item.source = mapSource(sources, req)
			if kept, ok := keptMap(item, req.Target); ok {
				item = kept
			} else if src, err := open(m.Asset); err != nil {
				problem("index", err.Error())
			} else {
				item.cut = src.planCut(areaAround(req.Home.Lat, req.Home.Lon, req.RadiusKm))
				item.Size, item.Cut = int64(item.cut.Download), true
			}
		}
		plan.Items = append(plan.Items, item)
	} else if len(sources) > 1 {
		// One map for the drive, home's file name: every country's tiles, a
		// distant country's at overview zooms only when cutting.
		first := sources[0].Map
		if !safeRel(first.Path) {
			problem("bad", first.Path)
		}
		item := Item{Kind: "map", dest: filepath.Join(req.Target, filepath.FromSlash(first.Path)), Cut: cutting,
			source: mapSource(sources, req)}
		var titles []string
		for _, r := range sources {
			titles = append(titles, r.Map.Asset)
		}
		item.Title = strings.Join(titles, " + ")
		if kept, ok := keptMap(item, req.Target); ok {
			item = kept
		} else {
			for _, r := range sources {
				src, err := open(r.Map.Asset)
				if err != nil {
					problem("index", err.Error())
					break
				}
				cut := src.planAll()
				if cutting {
					cut = src.planCut(areaAround(req.Home.Lat, req.Home.Lon, req.RadiusKm))
				}
				item.merge = append(item.merge, cut)
				item.Size += int64(cut.Download)
			}
		}
		if len(region.Center) == 2 {
			item.lat, item.lon = region.Center[1], region.Center[0]
		}
		if h := req.Home; h != nil {
			item.lat, item.lon = h.Lat, h.Lon
		}
		plan.Items = append(plan.Items, item)
	}
	// The road networks are not cut to the radius; ~35 MB for a whole country.
	for _, r := range regions {
		if a := r.Routing; a != nil {
			if !safeRel(a.Path) {
				problem("bad", a.Path)
			}
			plan.Items = append(plan.Items, assetItem("routing", a, req.Target))
		}
	}
	for _, r := range regions {
		if a := r.Places; a != nil {
			if !safeRel(a.Path) {
				problem("bad", a.Path)
			}
			plan.Items = append(plan.Items, assetItem("places", a, req.Target))
		}
	}
	// A stick carries the Varu app for every system, so it opens on any computer.
	if volumeRoot {
		for i := range index.Desktop {
			if d := &index.Desktop[i]; safeRel(d.Path) {
				plan.Items = append(plan.Items, assetItem("desktop", d, req.Target))
			} else {
				problem("bad", d.Path)
			}
		}
	}
	for _, name := range req.Library {
		// A book several countries offer is fetched once.
		for _, r := range regions {
			if !slices.ContainsFunc(r.Library, func(b Book) bool { return b.Name == name }) {
				continue
			}
			for _, b := range r.Library {
				if b.Name != name {
					continue
				}
				if !safeRel(b.File) || strings.ContainsAny(b.File, `/\`) {
					problem("bad", b.File)
					continue
				}
				plan.Items = append(plan.Items, Item{
					Kind: "book", Title: b.Title, Size: b.Size, url: b.URL, sha256: b.SHA256,
					dest: filepath.Join(req.Target, "library", b.File),
				})
				// Without it the device builds the index itself, which is slow on a phone.
				if s := b.Search; s != nil && safeRel(s.Path) && strings.HasPrefix(s.Path, "library/") {
					it := assetItem("book", s, req.Target)
					it.Title = b.Title
					plan.Items = append(plan.Items, it)
				}
			}
			break
		}
	}

	free, fs, err := diskInfo(req.Target)
	if err != nil {
		problem("path", err.Error())
	}
	plan.Free, plan.FS = free, fs
	for i := range plan.Items {
		it := &plan.Items[i]
		it.Have = existing(it.dest, it.Size)
		if it.Kind == "app" {
			if it.extra {
				plan.Needed += extraBundleKeep
			} else {
				plan.Needed += region.Bundle.Unpacked // extracted every time, over the old copy
			}
			continue
		}
		if it.merge != nil {
			it.Have = 0 // made fresh every time
			var size uint64
			for _, c := range it.merge {
				size += c.Size
			}
			plan.Needed += int64(size)
			if isFAT(fs) && size > fat32Max {
				problem("fat32", it.Title)
			}
			continue
		}
		if it.cut != nil {
			it.Have = 0 // a cut is made fresh every time
			plan.Needed += int64(it.cut.Size)
			continue
		}
		plan.Needed += it.Size - it.Have
		if isFAT(fs) && it.Size > fat32Max {
			problem("fat32", it.Title)
		}
	}
	if err == nil && plan.Needed > plan.Free {
		problem("space", "")
	}
	// A stick must work on every computer, whichever made it.
	if volumeRoot && !portable(fs) {
		problem("portable", fs)
	}
	return plan
}

// assetItem downloads a release file to its place on the drive.
func assetItem(kind string, a *Asset, target string) Item {
	return Item{Kind: kind, Title: a.Asset, Size: a.Size, url: base(a.Asset), sha256: a.SHA256,
		dest: filepath.Join(target, filepath.FromSlash(a.Path))}
}

// base marks an asset name as relative to the release; Job resolves it.
func base(asset string) string { return "release:" + asset }

// chosenRegions finds the countries a request asks for, home first, and
// sets req.Region to the home country: the first chosen one whose bounds
// hold home, else the first. missing is a requested id the release lacks.
func chosenRegions(index *Index, req *Request) (regions []*Region, missing string) {
	ids := req.Regions
	if len(ids) == 0 {
		ids = []string{req.Region}
	}
	for _, id := range ids {
		if slices.ContainsFunc(regions, func(r *Region) bool { return r.ID == id }) {
			continue
		}
		i := slices.IndexFunc(index.Regions, func(r Region) bool { return r.ID == id })
		if i < 0 {
			return nil, id
		}
		regions = append(regions, &index.Regions[i])
	}
	if h := req.Home; h != nil {
		if i := slices.IndexFunc(regions, func(r *Region) bool { return r.contains(h) }); i > 0 {
			home := regions[i]
			regions = append([]*Region{home}, slices.Delete(slices.Clone(regions), i, i+1)...)
		}
	}
	req.Region = regions[0].ID
	req.Regions = nil
	if len(regions) > 1 {
		for _, r := range regions {
			req.Regions = append(req.Regions, r.ID)
		}
	}
	return regions, ""
}

// contains reports whether h lies within the country's bounds.
func (r *Region) contains(h *Home) bool {
	return len(r.Bounds) == 4 && h.Lon >= r.Bounds[0] && h.Lat >= r.Bounds[1] && h.Lon <= r.Bounds[2] && h.Lat <= r.Bounds[3]
}

func safeRel(p string) bool { return p != "" && filepath.IsLocal(filepath.FromSlash(p)) }

// existing reports how much of a download is already on disk.
func existing(dest string, size int64) int64 {
	if info, err := os.Stat(dest); err == nil && info.Size() == size {
		return size
	}
	if info, err := os.Stat(dest + ".part"); err == nil {
		return min(info.Size(), size)
	}
	return 0
}

// datedBook is one edition's file in library/ (book_YYYY-MM): the archive,
// its index or an unfinished download of either.
var datedBook = regexp.MustCompile(`^(.+)_(\d{4}-\d{2})\.(?:zim|search)(?:\.part)?$`)

// replacesOlder reports whether a finished item is a book archive in the
// drive's library/ whose download was checked (by size or checksum), so the
// earlier editions it replaces can go. Without either check a captive portal's
// web page could pass for the new edition.
func replacesOlder(it *Item, target string) bool {
	return it.Kind == "book" && strings.HasSuffix(it.dest, ".zim") &&
		filepath.Dir(it.dest) == filepath.Join(target, "library") &&
		(it.Size > 0 || it.sha256 != "")
}

// removeOlderEditions deletes earlier editions of file's book from dir,
// partial downloads included; newer ones stay.
func removeOlderEditions(dir, file string) {
	m := datedBook.FindStringSubmatch(file)
	if m == nil {
		return
	}
	entries, _ := os.ReadDir(dir)
	for _, e := range entries {
		if o := datedBook.FindStringSubmatch(e.Name()); o != nil && o[1] == m[1] && o[2] < m[2] {
			// A copy another program holds open (Windows) stays.
			_ = os.Remove(filepath.Join(dir, e.Name()))
		}
	}
}

// hasForeignFiles reports whether dir holds anything a Varu drive (or an
// interrupted install of one) would not.
func hasForeignFiles(dir string) bool {
	entries, _ := os.ReadDir(dir)
	for _, e := range entries {
		name := e.Name()
		if !slices.Contains(varuNames, name) && !strings.HasPrefix(name, "Start-") && !strings.HasPrefix(name, "._") {
			return true
		}
	}
	return false
}

var varuNames = []string{"app", "bin", "maps", "pois", "docs", "library", "licenses",
	"manifest.json", "build-info.json", "README.txt", ".DS_Store"}

// portable says whether Windows, macOS and Linux all read and write fs.
func portable(fs string) bool { return isFAT(fs) || strings.EqualFold(fs, "exfat") }

func isFAT(fs string) bool {
	switch strings.ToLower(fs) {
	case "msdos", "fat", "fat16", "fat32", "vfat":
		return true
	}
	return false
}

func isFile(path string) bool {
	info, err := os.Stat(path)
	return err == nil && info.Mode().IsRegular()
}

// Job runs one plan. Downloads go one at a time, to be kind to the mirrors.
type Job struct {
	Target string
	Plan   Plan
	Source *url.URL
	Client *http.Client
	Phone  bool // leave out the desktop launchers, which a phone cannot run

	mapSource string // set when this run's map step succeeded

	done     atomic.Int64
	mu       sync.Mutex
	current  *Item
	errors   []string
	details  []string
	finished bool
}

type Progress struct {
	Target   string   `json:"target"`
	USB      bool     `json:"usb"`
	Items    []Item   `json:"items"` // the whole list, in the order it is installed
	Current  *Item    `json:"current,omitempty"`
	Done     int64    `json:"done"`
	Total    int64    `json:"total"`
	Errors   []string `json:"errors"`
	Details  []string `json:"details"` // the system's own words for what failed, to share when reporting
	Finished bool     `json:"finished"`
}

func (j *Job) snapshot() Progress {
	j.mu.Lock()
	defer j.mu.Unlock()
	var total int64
	for _, it := range j.Plan.Items {
		total += it.Size
	}
	return Progress{
		Target: j.Target, USB: j.Plan.USB, Items: append([]Item{}, j.Plan.Items...), Current: j.current,
		Done: j.done.Load(), Total: total,
		Errors: append([]string{}, j.errors...), Details: append([]string{}, j.details...), Finished: j.finished,
	}
}

func (j *Job) fail(err error) {
	j.mu.Lock()
	j.errors = append(j.errors, err.Error())
	var d detailed
	if errors.As(err, &d) {
		j.details = append(j.details, d.detail)
	}
	j.mu.Unlock()
}

// Run installs everything it can. Like the builder, a failed part does not
// stop the others, and the manifest lists only what actually arrived.
func (j *Job) Run() {
	defer func() {
		j.mu.Lock()
		j.current, j.finished = nil, true
		j.mu.Unlock()
	}()
	if err := os.MkdirAll(j.Target, 0o755); err != nil {
		j.fail(err)
		return
	}
	for i := range j.Plan.Items {
		it := &j.Plan.Items[i]
		j.mu.Lock()
		j.current = it
		j.mu.Unlock()
		var err error
		if it.merge != nil {
			err = writeCuts(it.dest, it.merge, it.lat, it.lon, func(n int64) { j.done.Add(n) })
		} else if it.cut != nil {
			h := j.Plan.req.Home
			err = it.cut.write(it.dest, h.Lat, h.Lon, func(n int64) { j.done.Add(n) })
		} else {
			err = j.fetch(it)
		}
		if err == nil && it.Kind == "app" {
			// Unpacking writes hundreds of files: give a drive that drops out a
			// moment to come back, as downloads do.
			for tries := 1; ; tries++ {
				if it.extra {
					err = takeExtras(it.dest, j.Target, it.region, j.Plan.req.Pois)
				} else {
					err = extract(it.dest, j.Target, j.Phone)
				}
				if err == nil || tries == 3 {
					break
				}
				time.Sleep(diskPause)
			}
		}
		if err == nil && it.Kind == "map" {
			j.mapSource = it.source
		}
		if err == nil && replacesOlder(it, j.Target) {
			// A refresh needs room for both editions until the new one is complete.
			removeOlderEditions(filepath.Dir(it.dest), filepath.Base(it.dest))
		}
		if err != nil {
			j.fail(fmt.Errorf("%s: %w", it.Title, err))
			if it.Kind == "app" && !it.extra {
				return // without the app there is no drive to put the rest on
			}
		}
	}
	if len(j.Plan.regions) > 1 {
		if err := keepHomeGuide(j.Target, j.Plan.regions[0].ID); err != nil {
			j.fail(err)
		}
	}
	if err := keepPlaces(j.Target, j.Plan.regions, j.Plan.req); err != nil {
		j.fail(err)
	}
	if err := writeManifest(j.Target, j.Plan.regions, j.Plan.req, j.Plan.release, j.mapSource); err != nil {
		j.fail(err)
	}
	if j.Plan.USB {
		prepareStick(j.Target)
	}
}

func (j *Job) resolve(u string) string {
	if name, ok := strings.CutPrefix(u, "release:"); ok {
		return j.Source.JoinPath(name).String()
	}
	return u
}

// fetch downloads it.url to it.dest, resuming from dest.part and checking
// size and SHA-256 before the file takes its final name.
func (j *Job) fetch(it *Item) error {
	if existing(it.dest, it.Size) == it.Size && isFile(it.dest) {
		j.done.Add(it.Size)
		return nil
	}
	for tries := 1; ; tries++ {
		mark := j.done.Load()
		err := j.download(it)
		var disk diskError
		if !errors.As(err, &disk) {
			return err
		}
		if tries == 4 || settled(disk.err) {
			log.Printf("install: %s: %s", it.Title, describeDisk(disk.err))
			return diskTrouble(disk.err, j.Phone)
		}
		// The drive went away for a moment (a loose plug, a tired stick) and
		// took the open file with it: start again from what reached it.
		j.done.Store(mark)
		time.Sleep(diskPause)
	}
}

// detailed is an error that carries the system's own wording of the cause.
type detailed struct {
	error
	detail string
}

func (e detailed) Unwrap() error { return e.error }

// describeDisk is the failing call, the path and the error number, for a
// report that says exactly what the drive or the phone refused.
func describeDisk(err error) string {
	text := err.Error()
	var errno syscall.Errno
	if errors.As(err, &errno) {
		text += fmt.Sprintf(" (errno %d)", int(errno))
	}
	return text
}

// unsupported says the storage lacks an operation, which waiting does not cure.
func unsupported(err error) bool {
	return errors.Is(err, syscall.ENOSYS) || errors.Is(err, syscall.EINVAL) ||
		errors.Is(err, syscall.ENOTSUP) || errors.Is(err, syscall.EOPNOTSUPP)
}

// settled says a failed write will fail again: retrying would only wait.
func settled(err error) bool {
	return unsupported(err) || errors.Is(err, syscall.ENOSPC) || errors.Is(err, syscall.EFBIG)
}

// diskTrouble is what a drive that keeps failing writes looks like to people:
// the cause when it is known, told for a phone or for a stick.
func diskTrouble(err error, phone bool) error {
	var msg string
	switch {
	case errors.Is(err, syscall.ENOSPC) && phone:
		msg = "there is not enough free space. Free some space on the phone, or choose another place to put Varu, then open the installer again: it continues where it stopped"
	case errors.Is(err, syscall.ENOSPC):
		msg = "the drive is full. Free some space on it or use a bigger one, then run the installer again: it continues where it stopped"
	case errors.Is(err, syscall.EFBIG) && phone:
		msg = "the file is too big for the format of this storage (FAT32 cannot hold 4 GiB). Choose the phone's own storage, or format the memory card as exFAT"
	case errors.Is(err, syscall.EFBIG):
		msg = "the file is too big for the format of this drive (FAT32 cannot hold 4 GiB). Format the stick as exFAT"
	case errors.Is(err, syscall.EACCES) || errors.Is(err, syscall.EPERM) || errors.Is(err, syscall.EROFS):
		msg = "Varu is not allowed to write to this place, or it is read-only. Choose another place for Varu, then open the installer again"
	case unsupported(err):
		msg = "this storage does not support a step Varu needs. Choose another place for Varu (on a phone, the phone's own storage or the memory card), then open the installer again"
	case phone:
		msg = "the storage stopped responding while Varu was writing to it. If you chose the memory card, check that it is in place, or try the phone's own storage. Then open the installer again: it continues where it stopped"
	default:
		msg = "the drive stopped responding while Varu was writing to it. " +
			"Check that the stick is plugged in firmly (or try another port), then run the installer again: it continues where it stopped"
	}
	return detailed{errors.New(msg), describeDisk(err)}
}

// diskPause is how long a drive that failed a write gets to come back.
var diskPause = 5 * time.Second

// diskError marks a failure of the drive being written, as opposed to the network.
type diskError struct{ err error }

func (e diskError) Error() string { return e.err.Error() }
func (e diskError) Unwrap() error { return e.err }

func onDisk(err error) error {
	if err == nil {
		return nil
	}
	return diskError{err}
}

type diskWriter struct{ f *os.File }

func (d diskWriter) Write(p []byte) (int, error) {
	n, err := d.f.Write(p)
	return n, onDisk(err)
}

// download is one go at fetch, with a freshly opened partial file.
func (j *Job) download(it *Item) error {
	if err := os.MkdirAll(filepath.Dir(it.dest), 0o755); err != nil {
		return onDisk(err)
	}
	part := it.dest + ".part"
	f, err := os.OpenFile(part, os.O_CREATE|os.O_RDWR, 0o644)
	if err != nil {
		return onDisk(err)
	}
	defer f.Close()

	// Re-hash what an earlier run left, so the checksum covers the whole file.
	sum := sha256.New()
	var have int64
	// A new file has nothing to read back; some phone storage layers fail
	// reads on a file that was just created.
	if st, err := f.Stat(); err != nil {
		return onDisk(err)
	} else if st.Size() > 0 {
		if have, err = io.Copy(io.MultiWriter(sum, counter{&j.done}), f); err != nil {
			return onDisk(err)
		}
	}
	for attempt := 1; it.Size == 0 || have < it.Size; attempt++ {
		err = j.get(j.resolve(it.url), f, sum, &have)
		if err == nil {
			break
		}
		var final permanent
		var disk diskError
		if errors.As(err, &final) || errors.As(err, &disk) || attempt == 5 {
			return err
		}
		time.Sleep(time.Duration(attempt) * 3 * time.Second)
	}
	if it.Size > 0 && have != it.Size {
		return fmt.Errorf("got %d of %d bytes", have, it.Size)
	}
	if it.sha256 != "" && hex.EncodeToString(sum.Sum(nil)) != strings.ToLower(it.sha256) {
		f.Close()
		os.Remove(part)
		j.done.Add(-have)
		return errors.New("download is damaged (checksum mismatch); run the installer again")
	}
	if err := f.Close(); err != nil {
		return onDisk(err)
	}
	return onDisk(os.Rename(part, it.dest))
}

type permanent struct{ error }

// get appends the rest of url (from byte *have) to f.
func (j *Job) get(u string, f *os.File, sum hash.Hash, have *int64) error {
	req, err := http.NewRequest("GET", u, nil)
	if err != nil {
		return permanent{err}
	}
	req.Header.Set("User-Agent", "varu-installer/"+version)
	if *have > 0 {
		req.Header.Set("Range", fmt.Sprintf("bytes=%d-", *have))
	}
	resp, err := j.Client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	switch {
	case resp.StatusCode == http.StatusPartialContent && *have > 0:
	case resp.StatusCode == http.StatusOK:
		if *have > 0 { // the server ignored Range: start over
			if err := f.Truncate(0); err != nil {
				return onDisk(err)
			}
			if _, err := f.Seek(0, io.SeekStart); err != nil {
				return onDisk(err)
			}
			sum.Reset()
			j.done.Add(-*have)
			*have = 0
		}
	case resp.StatusCode == http.StatusRequestedRangeNotSatisfiable:
		return permanent{errors.New("the file on the server changed; delete " + f.Name() + " and run again")}
	case resp.StatusCode >= 500 || resp.StatusCode == http.StatusTooManyRequests:
		return fmt.Errorf("%s: %s", u, resp.Status)
	default:
		return permanent{fmt.Errorf("%s: %s", u, resp.Status)}
	}
	n, err := io.Copy(io.MultiWriter(diskWriter{f}, sum, counter{&j.done}), resp.Body)
	*have += n
	return err
}

type counter struct{ n *atomic.Int64 }

func (c counter) Write(p []byte) (int, error) { c.n.Add(int64(len(p))); return len(p), nil }

// extract unpacks the bundle over target. Entry names are checked so a
// damaged or hostile archive cannot write outside the target.
func extract(archive, target string, phone bool) error {
	r, err := zip.OpenReader(archive)
	if err != nil {
		return err
	}
	defer r.Close()
	for _, zf := range r.File {
		name := filepath.FromSlash(zf.Name)
		if !filepath.IsLocal(name) {
			return fmt.Errorf("unsafe path in archive: %q", zf.Name)
		}
		if phone && (strings.HasPrefix(zf.Name, "bin/") || strings.HasPrefix(zf.Name, "Start-") || zf.Name == "README.txt") {
			continue
		}
		dest := filepath.Join(target, name)
		if zf.FileInfo().IsDir() {
			if err := os.MkdirAll(dest, 0o755); err != nil {
				return err
			}
			continue
		}
		if err := writeEntry(zf, dest); err != nil {
			return err
		}
	}
	return nil
}

func writeEntry(zf *zip.File, dest string) error {
	if err := os.MkdirAll(filepath.Dir(dest), 0o755); err != nil {
		return err
	}
	src, err := zf.Open()
	if err != nil {
		return err
	}
	defer src.Close()
	// A new file renamed over the old one: macOS kills a program whose file
	// was rewritten in place, as it remembers signatures per file.
	tmp := dest + ".new"
	out, err := os.Create(tmp)
	if err != nil {
		return err
	}
	_, err = io.Copy(out, src)
	if cerr := out.Close(); err == nil {
		err = cerr
	}
	if err == nil && zf.Mode()&0o111 != 0 {
		_ = os.Chmod(tmp, 0o755) // exFAT has no modes; macOS and Linux treat it all as executable
	}
	if err == nil {
		err = os.Rename(tmp, dest)
	}
	if err != nil {
		os.Remove(tmp)
	}
	return err
}

// takeExtras takes what another country adds to a drive from its bundle: the
// chosen place layers, merged into the drive's own, and its guide, kept as
// app/guides/<id>.json. Entry names are checked like extract's.
func takeExtras(archive, target, id string, layers []string) error {
	r, err := zip.OpenReader(archive)
	if err != nil {
		return err
	}
	defer r.Close()
	for _, zf := range r.File {
		if !filepath.IsLocal(filepath.FromSlash(zf.Name)) {
			return fmt.Errorf("unsafe path in archive: %q", zf.Name)
		}
		if zf.Name == "app/guides.json" {
			if err := writeEntry(zf, filepath.Join(target, "app", "guides", id+".json")); err != nil {
				return err
			}
			continue
		}
		layer, ok := strings.CutSuffix(strings.TrimPrefix(zf.Name, "pois/"), ".geojson")
		if !ok || !strings.HasPrefix(zf.Name, "pois/") || strings.Contains(layer, "/") || !slices.Contains(layers, layer) {
			continue
		}
		if err := mergeLayer(zf, filepath.Join(target, "pois", layer+".geojson")); err != nil {
			return fmt.Errorf("%s: %w", zf.Name, err)
		}
	}
	return nil
}

// layerFile is the part of a place layer's GeoJSON the installer keeps.
type layerFile struct {
	Type     string            `json:"type"`
	Features []json.RawMessage `json:"features"`
}

// mergeLayer adds the features of a bundle's place layer to the one on the
// drive, leaving out those already there: an object on a border is in both
// countries' data, with the same id.
func mergeLayer(zf *zip.File, dest string) error {
	have, err := os.ReadFile(dest)
	if errors.Is(err, os.ErrNotExist) {
		return writeEntry(zf, dest)
	}
	if err != nil {
		return err
	}
	var fc layerFile
	if err := json.Unmarshal(have, &fc); err != nil {
		return err
	}
	rc, err := zf.Open()
	if err != nil {
		return err
	}
	defer rc.Close()
	var more layerFile
	if err := json.NewDecoder(rc).Decode(&more); err != nil {
		return err
	}
	seen := map[string]bool{}
	featureID := func(f json.RawMessage) string {
		var v struct {
			ID json.RawMessage `json:"id"`
		}
		_ = json.Unmarshal(f, &v)
		return string(v.ID)
	}
	for _, f := range fc.Features {
		if id := featureID(f); id != "" {
			seen[id] = true
		}
	}
	for _, f := range more.Features {
		if id := featureID(f); id == "" || !seen[id] {
			fc.Features = append(fc.Features, f)
			seen[id] = true
		}
	}
	out, err := json.Marshal(fc)
	if err != nil {
		return err
	}
	return os.WriteFile(dest, out, 0o644)
}

// keepHomeGuide keeps the guide the home country's bundle came with also as
// app/guides/<id>.json, beside the other countries'.
func keepHomeGuide(target, id string) error {
	raw, err := os.ReadFile(filepath.Join(target, "app", "guides.json"))
	if err != nil {
		return nil // a bundle without a guide
	}
	dest := filepath.Join(target, "app", "guides", id+".json")
	if err := os.MkdirAll(filepath.Dir(dest), 0o755); err != nil {
		return err
	}
	return os.WriteFile(dest, raw, 0o644)
}

// Earlier is what a drive was installed with, and which place layers it
// was offered (nil before that was recorded).
type Earlier struct {
	Request
	Offered []string `json:"offered"`
	Books   []string `json:"library_offered"` // nil before that was recorded
}

// installedChoices reads back what a drive was installed with, from the
// manifest writeManifest left there, so an update can start from it. Nil
// when dir holds no Varu.
func installedChoices(dir string) *Earlier {
	raw, err := os.ReadFile(filepath.Join(dir, "manifest.json"))
	if err != nil {
		return nil
	}
	var m struct {
		Region  string `json:"region"`
		Regions []struct {
			ID string `json:"id"`
		} `json:"regions"`
		Home *struct {
			Home
			RadiusKm float64 `json:"radius_km"`
		} `json:"home"`
		Pois    []struct{ ID string }   `json:"pois"`
		Library []struct{ Name string } `json:"library"`
		Offered []string                `json:"pois_offered"`
		Books   []string                `json:"library_offered"`
	}
	if json.Unmarshal(raw, &m) != nil || m.Region == "" {
		return nil
	}
	req := &Earlier{Request{Target: dir, Region: m.Region, Pois: []string{}, Library: []string{}}, m.Offered, m.Books}
	for _, r := range m.Regions {
		req.Regions = append(req.Regions, r.ID)
	}
	if m.Home != nil {
		home := m.Home.Home
		req.Home, req.RadiusKm = &home, m.Home.RadiusKm
	}
	for _, p := range m.Pois {
		req.Pois = append(req.Pois, p.ID)
	}
	for _, b := range m.Library {
		req.Library = append(req.Library, b.Name)
	}
	return req
}

// writeManifest updates the bundle's manifest.json to list what is really
// on the drive: the viewer shows only what the manifest lists. regions are
// the countries installed, home first; the bundle's manifest is the home
// country's, and with more countries it also lists them all.
func writeManifest(target string, regions []*Region, req Request, release, mapSource string) error {
	path := filepath.Join(target, "manifest.json")
	raw, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	var manifest map[string]any
	if err := json.Unmarshal(raw, &manifest); err != nil {
		return fmt.Errorf("manifest.json: %w", err)
	}
	region := regions[0]
	onDrive := func(a *Asset) bool { return a != nil && isFile(filepath.Join(target, filepath.FromSlash(a.Path))) }
	if m := firstMap(regions); m != nil && !onDrive(m) {
		delete(manifest, "map")
	}
	if !onDrive(region.Routing) {
		delete(manifest, "routing")
	}
	if !onDrive(region.Places) {
		delete(manifest, "places")
	}
	library := []map[string]any{}
	var booked []string
	for _, r := range regions {
		for _, b := range r.Library {
			info, err := os.Stat(filepath.Join(target, "library", b.File))
			if err != nil || !safeRel(b.File) || slices.Contains(booked, b.Name) {
				continue
			}
			booked = append(booked, b.Name)
			library = append(library, map[string]any{
				"file": "library/" + b.File, "name": b.Name, "title": b.Title,
				"language": b.Language, "size": info.Size(),
			})
		}
	}
	manifest["library"] = library
	if release == "" {
		release = version
	}
	manifest["release"] = release // the apps compare it with their own to offer updates
	if mapSource != "" {
		manifest["map_source"] = mapSource // so an unchanged map is not made again
	} else {
		delete(manifest, "map_source")
	}

	if len(regions) > 1 {
		manyCountries(manifest, target, regions)
	}
	pois := []any{}
	list, _ := manifest["pois"].([]any)
	for _, p := range list {
		layer, _ := p.(map[string]any)
		id, _ := layer["id"].(string)
		if !slices.Contains(req.Pois, id) {
			continue
		}
		if n, err := countFeatures(filepath.Join(target, "pois", id+".geojson")); err == nil {
			layer["count"] = n
			pois = append(pois, layer)
		}
	}
	manifest["pois"] = pois
	offered := []string{}
	for _, r := range regions {
		for _, p := range r.Pois {
			if !slices.Contains(offered, p.ID) {
				offered = append(offered, p.ID)
			}
		}
	}
	manifest["pois_offered"] = offered // so an update can add layers that are new since
	books := []string{}
	for _, r := range regions {
		for _, b := range r.Library {
			if !slices.Contains(books, b.Name) {
				books = append(books, b.Name)
			}
		}
	}
	manifest["library_offered"] = books

	if h := req.Home; h != nil {
		home := map[string]any{"lon": h.Lon, "lat": h.Lat, "name": h.Name}
		if req.RadiusKm > 0 {
			home["radius_km"] = req.RadiusKm
		}
		manifest["home"] = home
		if m, ok := manifest["map"].(map[string]any); ok {
			m["center"] = []float64{h.Lon, h.Lat}
			m["zoom"] = 11
		}
	}
	out, err := json.MarshalIndent(manifest, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(path, append(out, '\n'), 0o644)
}

// firstMap is the map file of the first country that has one: the drive's
// map, which holds the tiles of every country.
func firstMap(regions []*Region) *Asset {
	for _, r := range regions {
		if r.Map != nil {
			return r.Map
		}
	}
	return nil
}

// manyCountries adds what a drive with several countries lists beyond the
// home country's own manifest: the countries, their languages, a name for
// them all, one map over them, a road network and places file each, and
// the place layers any of them has.
func manyCountries(manifest map[string]any, target string, regions []*Region) {
	short := func(r *Region, lang string) string {
		name := r.Name[lang]
		if name == "" {
			name = r.Name["en"]
		}
		if _, after, ok := strings.Cut(name, "– "); ok {
			return after
		}
		return name
	}
	var languages []string
	for _, r := range regions {
		for _, l := range r.Languages {
			if l != "en" && !slices.Contains(languages, l) {
				languages = append(languages, l)
			}
		}
	}
	languages = append(languages, "en")
	names := map[string]string{}
	for _, lang := range languages {
		var parts []string
		for _, r := range regions {
			parts = append(parts, short(r, lang))
		}
		names[lang] = "Varu – " + strings.Join(parts, ", ")
	}
	manifest["languages"], manifest["name"] = languages, names

	list := []map[string]any{}
	west, south, east, north := 180.0, 90.0, -180.0, -90.0
	for _, r := range regions {
		entry := map[string]any{"id": r.ID, "name": r.Name, "country_code": r.CountryCode, "bounds": r.Bounds}
		if isFile(filepath.Join(target, "app", "guides", r.ID+".json")) {
			entry["guides"] = "guides/" + r.ID + ".json"
		}
		list = append(list, entry)
		if len(r.Bounds) == 4 {
			west, south, east, north = min(west, r.Bounds[0]), min(south, r.Bounds[1]), max(east, r.Bounds[2]), max(north, r.Bounds[3])
		}
	}
	manifest["regions"] = list

	if m, ok := manifest["map"].(map[string]any); ok && west < east {
		m["bounds"] = []float64{west, south, east, north}
		// Without a home the map opens over all of them.
		m["center"] = []float64{(west + east) / 2, (south + north) / 2}
		m["zoom"] = math.Floor(2*math.Log2(560/max(east-west, (north-south)*1.3))) / 2
	}

	for _, key := range []string{"routing", "places"} {
		var files []string
		for _, r := range regions {
			a := r.Routing
			if key == "places" {
				a = r.Places
			}
			if a != nil && isFile(filepath.Join(target, filepath.FromSlash(a.Path))) {
				files = append(files, a.Path)
			}
		}
		if len(files) == 0 {
			continue
		}
		part, ok := manifest[key].(map[string]any)
		if !ok {
			part = map[string]any{}
		}
		if file, _ := part["file"].(string); !slices.Contains(files, file) {
			part["file"] = files[0] // the home country's network is missing: older readers get another
		}
		part["files"] = files
		manifest[key] = part
	}

	layers, _ := manifest["pois"].([]any)
	byID := map[string]map[string]any{}
	for _, l := range layers {
		if layer, ok := l.(map[string]any); ok {
			byID[fmt.Sprint(layer["id"])] = layer
		}
	}
	for _, r := range regions {
		for _, p := range r.Pois {
			layer, ok := byID[p.ID]
			if !ok {
				layer = map[string]any{"id": p.ID, "file": "pois/" + p.ID + ".geojson", "label": map[string]any{},
					"color": p.Color, "default": p.Default}
				byID[p.ID] = layer
				layers = append(layers, layer)
			}
			labels, _ := layer["label"].(map[string]any)
			if labels == nil {
				labels = map[string]any{}
				layer["label"] = labels
			}
			for lang, text := range p.Label {
				if _, have := labels[lang]; !have {
					labels[lang] = text
				}
			}
		}
	}
	manifest["pois"] = layers
}

// keepPlaces removes the place layers that were not chosen and, for a
// radius install, the places farther than the radius from home.
func keepPlaces(target string, regions []*Region, req Request) error {
	var layers []PoiLayer
	for _, r := range regions {
		for _, p := range r.Pois {
			if !slices.ContainsFunc(layers, func(l PoiLayer) bool { return l.ID == p.ID }) {
				layers = append(layers, p)
			}
		}
	}
	for _, layer := range layers {
		path := filepath.Join(target, "pois", layer.ID+".geojson")
		if !slices.Contains(req.Pois, layer.ID) {
			_ = os.Remove(path)
			continue
		}
		if req.RadiusKm <= 0 || req.Home == nil {
			continue
		}
		var fc struct {
			Type     string            `json:"type"`
			Features []json.RawMessage `json:"features"`
		}
		raw, err := os.ReadFile(path)
		if err != nil {
			continue // a layer that failed to build is simply absent
		}
		if err := json.Unmarshal(raw, &fc); err != nil {
			return fmt.Errorf("%s: %w", layer.ID, err)
		}
		kept := fc.Features[:0]
		for _, f := range fc.Features {
			var point struct {
				Geometry struct {
					Coordinates []float64 `json:"coordinates"`
				} `json:"geometry"`
			}
			if json.Unmarshal(f, &point) == nil && len(point.Geometry.Coordinates) == 2 &&
				distanceKm(req.Home.Lat, req.Home.Lon, point.Geometry.Coordinates[1], point.Geometry.Coordinates[0]) <= req.RadiusKm {
				kept = append(kept, f)
			}
		}
		fc.Features = kept
		out, err := json.Marshal(fc)
		if err != nil {
			return err
		}
		if err := os.WriteFile(path, out, 0o644); err != nil {
			return err
		}
	}
	return nil
}

func countFeatures(path string) (int, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return 0, err
	}
	var fc struct {
		Features []json.RawMessage `json:"features"`
	}
	err = json.Unmarshal(raw, &fc)
	return len(fc.Features), err
}

// distanceKm is the great-circle distance between two points.
func distanceKm(lat1, lon1, lat2, lon2 float64) float64 {
	const r = 6371.0
	rad := math.Pi / 180
	dLat, dLon := (lat2-lat1)*rad, (lon2-lon1)*rad
	a := math.Sin(dLat/2)*math.Sin(dLat/2) + math.Cos(lat1*rad)*math.Cos(lat2*rad)*math.Sin(dLon/2)*math.Sin(dLon/2)
	return 2 * r * math.Asin(math.Sqrt(a))
}
