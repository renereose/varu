# Varu for developers

How Varu is built, released and tested. The user guides are in the [README](../README.md) (English) and [README.et.md](../README.et.md) (eesti keeles).

This repository does not contain the content. It contains the pieces that
turn freely available content into a drive:

| Piece | What it is | Folder |
|---|---|---|
| **Desktop app** | Varu for macOS, Windows and Linux: one window that installs Varu and then shows it | `desktop/` |
| **Installer** | The setup wizard inside the apps: puts Varu on a USB stick, a computer or a phone | `installer/`, `android/` |
| **Builder** | A Python tool that downloads everything for a region and assembles the drive | `builder/`, `regions/`, `sources.toml` |
| **Launcher** | A small Go program on the drive that serves it to the browser | `launcher/` |
| **Router** | Varu's own offline directions: builds a road network from OpenStreetMap and finds routes on it | `router/` |
| **Library reader** | Varu's own reader for the ZIM books (Wikipedia and others): pages, images, files, and search by title and inside the text | `zim/` |
| **Map files** | The PMTiles format, shared by the installer (which cuts maps) and the pocket renderer (which reads them) | `pmtiles/` |
| **Pocket renderer** | Draws e-ink map screens from a drive, for a planned Raspberry Pi pocket device; for now it writes PNG mock-ups | `pocket/` |
| **Viewer** | The web pages you see: start page, map and library | `viewer/` |
| **Web app** | Varu from a web page, for iPhones and anyone without the apps: the launcher compiled to WebAssembly, run by a service worker over files saved in the browser | `web/` |

## Status

Early. What has been exercised so far:

- Launcher: unit-tested, cross-compiles for Windows, macOS, Linux and
  Android. Run for real on Linux and macOS.
- Viewer: start page and map load in a headless browser with zero network
  requests leaving the machine, against a current Protomaps build.
- Viewer: "show my location" checked in a browser posing as a phone; not yet
  on a real phone.
- Directions: built from the full Estonia extract (36 MB with street names,
  0.15 s to load, Tallinn → Tartu found in under 50 ms on a Mac) and driven
  in a headless browser with mouse, keyboard and long-press. Live directions
  (Start) walked in a browser posing as a phone, position by position,
  including leaving the route. Not yet timed on a Pi or tried on a phone
  outdoors.
- Map search: the address register's whole-country extract (1.38 million
  addresses, 30 MB) becomes 775,000 towns, streets and house addresses in a
  10 MB file in about 15 s. The launcher loads it in under a second at the
  first search and answers in 20–60 ms on a Mac (a full scan). Searched,
  picked and routed in a headless browser. Not yet timed on a phone.
- Builder: the `app`, `launcher`, `maps`, `pois` and `manifest` steps have
  run end to end for the Kuressaare sample. `library` and `documents` have
  not run against the real services yet.
- Library reader: reads the real books (Vikipeedia, 761,588 entries; WikiMed;
  the post-disaster library) in about a millisecond to open and 5–15 ms per
  page or title search on a Mac; pages, images, PDFs and title search checked
  in a browser and in the Android app (Android 15 emulator).
- Library search inside the text: each book's index is built with the
  release (Vikipeedia: 264,000 articles in under 2 minutes on a Mac,
  183 MB, about 150 MB of memory while building) and downloaded with the
  book, so devices only build one if it is missing; searches take 15–100 ms.
- Desktop app: built for all three systems on a Mac. On macOS it has run end
  to end: wizard, install, map, library, and opening from a stick's
  `Varu-macOS.dmg` on a computer without Varu. The Linux AppImage has started
  from a stick in Ubuntu 24.04 (in a container). Not yet run on Windows.
- Installer: unit-tested and run end to end on macOS against a locally
  built release, including the radius map cut and the Android flow in
  phone mode. Not yet run on Windows or on a phone.
- Pocket renderer: draws 1-bit and 4-grey screens from the release drive,
  under 0.1 s each on a Mac (the busiest: central Tallinn at 648×480);
  mock-ups of Tallinn, Tartu and Rõuge at zooms 10, 12 and 14 with
  `make mockups DRIVE=…`. Cross-compiles for the
  Pi (64-bit, and 32-bit ARMv6 for a Pi Zero W) but has not run on a Pi or
  drawn on a real e-ink panel; there is no panel driver, GPS or buttons yet.

Expect the first real build to need small fixes. The likeliest places are
listed in [ROADMAP.md](ROADMAP.md).

## Building it yourself

You need Python 3.11+, Go 1.22+, and the
[`pmtiles` command](https://github.com/protomaps/go-pmtiles/releases) on your
PATH. Node 20+ only for the desktop app (`make desktop`). No Docker.

```sh
make test      # run all tests
make sample    # small trial drive in ./drive (one town, a few MB)
make run       # start it from source and open the browser
```

A full drive, written straight to a mounted USB stick:

```sh
python3 -m builder --region ee --out /Volumes/VARU      # macOS
python3 -m builder --region ee --out /media/$USER/VARU  # Linux
python3 -m builder --region ee --out E:\                # Windows
```

To try the installer against a locally built release:

```sh
make sample
python3 -m builder.release --region ee-sample --drive ./drive --out ./dist
cd installer && go run . -source ../dist
```

or the desktop app around it (`make desktop` first):

```sh
VARU_SOURCE=$PWD/dist build/desktop/mac-universal/Varu.app/Contents/MacOS/Varu
```

or on an Android phone on the same Wi-Fi, with a test build that installs
from this computer (`ipconfig getifaddr en0` gives its address):

```sh
VARU_SOURCE=http://192.168.1.20:8000/ sh android/build.sh dev build/android-test
(cd dist && python3 -m http.server 8000)
adb install -r build/android-test/Varu.apk
```

Varu books (`books/`, see `docs/plans/varu-books.md`) are built into
`library/varu-books_<YYYY-MM>.zim` and its `.search` with
`python3 -m builder.books --out ./drive [--cache DIR] [--only ID]`. It needs Go,
`pdftoppm` and `pdfinfo` (poppler) and `cwebp` (libwebp) on the PATH.

A region file lists the shelf like any book, with `source = "varu"`. The builder's
`books` step then builds it into the drive's `library/` and `manifest.json` lists
it. The `library` step skips such entries, so `--skip library` still builds the
shelf; `--skip books` leaves it out. To refresh one drive's shelf:
`python3 -m builder --region ee --out ./drive --only books,manifest`.

Useful builder options:

```sh
--dry-run               # show what would be downloaded, change nothing
--only maps,pois        # run some steps
--skip library          # leave some out
--refresh               # fetch maps and place layers again
--planet-build 20261120 # pin the map to one Protomaps daily build
```

The build can be interrupted and re-run. Finished downloads are kept and
partial ones resume. If a step fails, the others still run and the drive
works with whatever was built.

**Format the stick as exFAT.** It is the only file system that Windows, macOS
and Linux all read and write and that holds files larger than 4 GB. The
wizard does this for you (macOS: `diskutil`; Windows: `Format-Volume`, after
the usual permission prompt; Linux: UDisks, which needs `exfatprogs`).

## How it works

```
 Varu app (desktop or Android), or Start-* in a browser
        │
        ▼
 bin/<os>-<arch>/varu  ── serves http://localhost:8480 ──▶  the app's window
        │                                                      │
        ├── app/         viewer + MapLibre + fonts             ├── start page
        ├── maps/*.pmtiles   read with HTTP Range requests     ├── map
        ├── maps/*.graph     road network ─▶ /api/route        ├── directions
        ├── maps/*.places    addresses ─▶ /api/places          ├── map search
        ├── pois/*.geojson   hospitals, pharmacies, water …    │
        ├── docs/            PDFs                              │
        └── library/*.zim   read by the launcher itself ──▶ /library/
            library/*.search  Varu's search index of each book, built with the release
```

### Releases

Releases are built on a Mac and published with one command, without
GitHub Actions:

```sh
sh release.sh v0.1.2 --dry-run    # build everything into dist/ and stop
sh release.sh v0.1.2              # build, tag and publish the release
sh release.sh v0.1.2 --keep-data  # the same, reusing the last map and places
sh release.sh v0.1.2 --needs-app v0.1.0  # the oldest app that can use this release
```

`--keep-data` is for a release that changes the apps, not the data: the map,
roads, addresses and place layers from the last build in `build/` are used
again instead of being downloaded and built anew. Anything missing there is
still built. They are uploaded with the release all the same, because an app
may install from any release (below).

`--needs-app vX.Y.Z` sets `needs_app` (below). It is required when the app
code changed since the last release tag, and may not be newer than the
release.

After the release, the web app is built from every country's drive
and published on GitHub Pages (`web/publish.sh`): the `gh-pages` branch is
replaced by one commit with just the site, and GitHub serves it at
https://varuapp.eu/. Before it, the large files go to
Cloudflare R2 (see [The web app](#the-web-app)). GitHub publishes each push with its own
"pages build and deployment" job; there is no workflow file in this
repository.

The domain varuapp.eu is set in `web/build.sh`, which also writes the `CNAME`
file into the site, so every publish keeps it. DNS at the registrar: apex `A`
records 185.199.108.153, 185.199.109.153, 185.199.110.153 and 185.199.111.153,
`AAAA` records 2606:50c0:8000::153, 2606:50c0:8001::153, 2606:50c0:8002::153
and 2606:50c0:8003::153, and a `www` `CNAME` to `renereose.github.io`. GitHub
redirects the old address, renereose.github.io/varu/, to the new one. The data
Worker still allows that origin, for browsers that installed Varu there.

It runs the tests, builds each country's drive with a fresh map and places
(without the Kiwix books, with Varu's handbooks), packages it with
`builder/release.py`, builds each
library book's search index (the books are downloaded once into
`~/.cache/varu/zim`, about 5.5 GB for Estonia, and kept for the next
release; the handbooks are copied there too), builds Varu
for macOS, Windows, Linux and Android and publishes them all as one GitHub
release. It publishes only a clean, up-to-date `main`.

An app installs from the newest release whose `needs_app` it meets, else from
the release with its own tag. So new books, maps, places and topics reach
installed apps without an app update. `regions.json` carries three top-level
keys, written by `builder/release.py` (`--release`, `--needs-app`, `--app`):

- `release`: this release.
- `needs_app`: the oldest app version that can use this release's content.
- `app`: the newest release that changed the app itself; an app offers an app
  update when it is newer than the running one.

Older files lack them, and readers then use the release with the app's own
tag. `release.sh` works the values out before the long build. "App code" is
`android`, `desktop`, `installer`, `launcher`, `router`, `zim` and `pmtiles`,
except `*_test.go`. When none changed since the last tag, `needs_app` and `app`
are carried over from the published `regions.json`. Otherwise `app` is this
release and `--needs-app` must be given (a `--dry-run` uses this release):

- the last `needs_app`, when older apps can still run this release's pages and
  data: they then get the content without updating;
- this release's version, when they cannot: people must update the app to get
  the new content. Android runs the launcher from the app but the pages from the
  release, so pages that need a newer launcher or app bridge need a higher
  `needs_app`. On desktop the launcher comes with the drive, so only changes
  the installer or the app itself must handle count.

- `regions.json` lists the countries, place layers and library books.
- `Varu-macOS.dmg`, `Varu-Windows.exe` (portable) and
  `Varu-Linux-x86_64.AppImage` are also what the wizard puts on USB sticks.
- `varu-<id>.zip` is the drive without its map and library.
- `<id>.pmtiles` is the country's map. For a radius install the installer
  cuts a smaller map out of it with HTTP range requests
  (`installer/pmtiles.go`, with the file format in `pmtiles/`), so only
  that part is downloaded.
- `<id>.graph` is the road network for directions (about 36 MB), always
  for the whole country.
- `<id>.places` holds the towns, streets and addresses the map's search box
  finds (about 10 MB), also for the whole country.
- Library books come straight from the Kiwix mirrors, pinned to the edition
  that was newest at release time, and are checked against Kiwix's SHA-256.
- The Varu handbooks are the exception: `varu-books_<YYYY-MM>.zim` and its
  `.search` are release assets, listed in `regions.json` with a
  `release:<file>` url and `"default": true`.

The Android APK must be signed with the same key in every release, or
phones refuse the update. The release key lives in
`~/.android/varu-release.keystore` with its password in the macOS Keychain
under "Varu Android release keystore". **Back up both**: without them no
future version can update the app on people's phones.

A browser cannot read a multi-gigabyte map straight off a disk, which is why
there is a launcher at all. It binds to `127.0.0.1` only, rejects requests
for other host names, hides dotfiles and never lists directories. Started
with `-lan`, or once **Share with other devices** is switched on from the
start page (`POST /api/share`), it also serves phones and other computers on
the same Wi-Fi from a second listener on `0.0.0.0`. That listener exists only
while sharing is on, it asks for the same port (Linux and some systems give
it the next one), and only the person at the computer can switch it: the
request must come from `127.0.0.1` and carry an `X-Varu: 1` header. Pages
inside the library's books share the launcher's origin, so a book's own
script could still switch it; Varu only ships books from the Kiwix catalogue and its own `books/`.

`manifest.json` on the drive lists what is actually there. The viewer shows
only what the manifest lists, so a drive without a library simply has a
greyed-out Library card.

### Where the content comes from

| Content | Source | Build step |
|---|---|---|
| Map tiles | [Protomaps](https://protomaps.com) daily build of OpenStreetMap, cut to the region with `pmtiles extract` | `maps` |
| Road network | The [Geofabrik](https://download.geofabrik.de) OpenStreetMap extract (`[routing]` in the region file, about 125 MB to download), turned into `maps/<id>.graph` by `router/cmd/varu-graph` | `routing` |
| Places | OpenStreetMap via the Overpass API, one query per layer, or an official list published as GeoJSON (`geojson =` in the region file) | `pois` |
| Addresses for search | Estonia: the address register's (ADS) monthly extract of valid addresses (`[places] ads =` in the region file, about 30 MB to download). Other countries: the addresses and named places in the `[routing]` OpenStreetMap extract (`[places] osm = true`), listed by `router/cmd/varu-addresses`. Either is turned into `maps/<id>.places` by `builder/places.py`; streets, settlements and municipalities are derived from the addresses | `places` |
| Wikipedia and reference works | ZIM archives from the [Kiwix catalogue](https://library.kiwix.org) | `library` |
| Varu handbooks | `books/`, reset from public-domain sources and translated | `books` |
| Documents | URLs listed in the region file | `documents` |
| Map renderer, fonts, icons | MapLibre GL JS, PMTiles, Protomaps basemaps, pinned and checksummed in `sources.toml` | `app` |

## The web app

For iPhones, iPads and anyone who can't use the apps, Varu can also be
installed from a web page. The page downloads a region into the
browser's private storage (the Origin Private File System), and a service
worker answers the app's pages from there, so it works offline and can be
added to the home screen.

- `web/build.sh site/ v0.1.12 build/ee build/lv …` turns built drives into
  the site: the website (`index.html`, at `/`), the install page
  (`install/`, at `/install/`), `sw.js`, `data/regions.json` (the countries,
  the first the default) and `data/<region>/` for each, with the drive's
  app, map, layers, road network and places (not the library), and
  `files.json` lists every file with its size and hash.
- The four countries come to about 3.7 GB, more than GitHub Pages allows
  (1 GB a site, 100 GB of traffic a month). So only files up to 4 MB stay
  on Pages; the larger ones (map, roads, places, `varu.wasm`) go in 48 MB
  parts to `site-r2/<region>/`, which `web/publish.sh` uploads to the
  Cloudflare R2 bucket `varu-data`, uploading only parts whose file
  changed. The Worker `web/data-worker.js` (deployed by `publish.sh`,
  with `wrangler` logged in to that Cloudflare account) serves the bucket
  at https://varu-data.renereose.workers.dev/, with range requests and
  CORS for the app's own pages. A country's `files.json` names that
  address in `sites`, and `at` says each part is there.
- The website and the install page use the app's own `tokens.css`, fonts and
  photos (`build.sh` copies them from `viewer/`), so they look alike and
  follow the same light and dark tokens. Their shared nav and footer are in
  `web/partials/`; `web/render.py` fills in both pages at the end of the
  build: the map picture of the app's start page, the country tiles (from
  `data/regions.json`), and the download buttons. Those link to the latest
  release's files (`Varu-macOS.dmg`, `Varu-Setup-Windows.exe`,
  `Varu-Windows.exe`, `Varu-Linux-x86_64.AppImage`, `Varu-Linux-arm64.AppImage`,
  `varu_<version>_amd64.deb` and `_arm64.deb`, `Varu.apk`: what `release.sh`
  publishes), with their sizes read from `dist/` (`VARU_DIST` to point
  elsewhere) when it holds them, and the version and date when the build's
  version is `vX.Y.Z`. The website's script sends home-screen launches and the
  old addresses `/varu/?manage` and `?region=` on to `install/`. `sw.js`
  keeps the site's pages, styles, scripts, fonts and photos for offline. The
  strings of the website are in `landing.js`, those of the installer in
  `install/strings.js`, the shared ones (nav, footer) in `site.js`.
- The launcher itself runs in the browser: `launcher/wasm.go` builds it for
  `GOOS=js`, and `sw.js` gives Go a small read-only file system over the
  saved files. Directions, address search and the map are the same code as
  on a drive; there is no second implementation.
- `download.js` keeps the saved files, each named by its path and hash.
  An update writes only the changed files beside the ones in use and then
  switches over by rewriting `.state`, so Varu keeps working throughout and
  an interrupted download carries on. Files no longer named are removed the
  next time the app opens.
- Step 1 offers each country in `regions.json`, one or more: those a link
  asks for (`?region=lv`, `?regions=lv,ee`), else those installed, else
  the browser's language's. Home is the first ticked in the list's order.
  Installing other countries replaces those saved, the old files going at
  the next status like an update's leftovers.
- With more than one country, `.state` adds `regions` (home first) and
  lists each country's files under `<region>/` (`lv/maps/lv.pmtiles`).
  They are saved under their own path and hash all the same, so adding or
  dropping a country, or going back to one, downloads only what is new.
  Only home brings the app, `varu.wasm` and `version` (the same in every
  country); the others bring their manifest, `app/guides.json`, layers and
  maps. When the launcher starts, `sw.js` makes one drive of them as the
  desktop installer would: the home country's app, every country's
  `maps/`, its guide as `app/guides/<region>.json`, each place layer with
  the features of all (an object on a border once), and a manifest that
  lists the countries, their languages and every road network and places
  file. Only the manifest and the layers are made in memory; the rest is
  read from the saved files. The map gets a file per country
  (`map.files`), which `map.js` draws as a source each, home on top.
- In step 2 people may leave out the street map (with its layers), address
  search and directions; `.state` remembers it, so updates respect it. The
  launcher's `/manifest.json` leaves out parts whose files are missing, so
  the pages hide them. Small files download eight at a time.
- `update.js` runs in the app's pages: when Varu opens with internet it
  compares each saved country's `files.json` with what is saved. Up to 50 MB (new app code, a
  new road network) updates on its own with a small banner; a new map asks
  first, as the phone may be on mobile data. There are no push
  notifications: those would need a server.
- A new `sw.js` does not take over while a page loads through the old
  one: the browser stops the old worker the moment it is idle, and a
  request that reaches it just then is never answered (Chrome then hangs
  the page). So it waits, and takes over when the install page is drawn
  (installing and "Open Varu" wait for it), when every Varu page has gone
  to the background (`update.js` asks; on a phone, the moment an app left
  open for days is idle), when "Reload" is pressed after an update, or
  when no Varu page is open.
- `varu.wasm` is built reproducibly (`-trimpath -buildvcs=false -buildid=`)
  and reads the version from a `version` file, so a release that leaves the
  Go code alone does not make phones download it again.
- The viewer pages carry `<base href="/">`, and every link is relative to
  it, so the same pages work at a drive's root and under `app/` on the site.
- On iPhone and iPad a Home Screen app keeps storage apart from Safari, so
  the page asks to be added to the Home Screen first and downloads there.
- `live/` is Varu online, to try before installing: `live/index.html`
  registers the same `sw.js` for that folder, and there it reads the site's
  `data/` over the network instead of saved files, small files whole and
  large ones in 256 KB pieces with HTTP Range requests. Nothing is saved.
  `live/<region>/` is that country (`live/lv/map.html`); anything else
  under `live/`, such as `live/ready.html#radio` from before there were
  countries, is redirected to the first country's. One country's launcher
  runs at a time: a page of another starts that one instead.
  The pages get `data-live`, so they say "online" instead of "stored on
  this device", and a banner that links to the install page with that
  country chosen. `live.html` is also the site's `404.html`, so a link to
  a page under `live/` in a browser that has not run Varu yet starts it
  and opens that page.

Not in the web app: the library (too large for browser storage, for now)
and sharing over Wi-Fi (a browser can't run a server). Browsers may clear
saved sites when the device runs low on space; the page asks for
persistent storage and says when it was not granted.

To try it: `VARU_DIST=dist VARU_DATA=../varu-r2/ sh web/build.sh /tmp/site/varu dev
build/ee build/lv`, then `python3 -m http.server -d /tmp/site 8730` and
open `http://localhost:8730/varu/` and `/varu/install/` (a service worker needs HTTPS or
localhost). The large files are then read from `/tmp/site/varu-r2/`
beside it instead of from R2. Without `VARU_DATA` the build points at R2,
which answers pages from localhost too. `live/` needs a server that
answers Range requests; Python's doesn't.

## Adding a region

Copy `regions/ee.toml` (or `regions/lv.toml`, which uses OpenStreetMap for
address search), then change the id, country code, bounding box, place
layers, library list and documents. A new country also needs an emergency
guide in `regions/guides/` (or none: leave `guides` out) and a source for
address search. Large countries may need a lower `maxzoom`: Finland's map is
1.7 GB at 14 and 3.1 GB at 15, and a release file may not pass 2 GB. Run it with `--dry-run` first, then
`--only maps,pois` to check the map before the long downloads.

Interface text lives in `viewer/js/common.js`. To add a language, add a block
there and list its code under `languages` in the region file.

The colours are the "Varu 2026" tokens at the top of `viewer/css/app.css`,
light and dark. Icons are drawn inline from `viewer/js/icons.js`; to add one,
copy the inside of its Lucide SVG there. A place layer's or situation's icon
is picked by its id (`POI_ICONS` in `poi-meta.js`, `ICONS` in `ready.js`); a layer
with an id not listed there gets a plain coloured dot.

Two content files sit next to the pages and ship with the app:

- `viewer/topics.json`: the library's hand-picked survival and DIY articles by
  topic. A book is named without its edition month (`wikipedia_et_all_maxi`),
  and a path is the article's address inside the book, not URL-encoded.
  `go test -run TestTopics ./launcher` checks the file; with
  `VARU_ZIM_DIR=~/.cache/varu/zim` it also checks every article exists in the
  books there, which `release.sh` does after indexing them.
- `regions/guides/<name>.json`: a country's emergency guide (steps, radio
  frequencies, home-supplies list), written for Varu from the official sources
  each entry names. A region file picks one with `guides = "ee"`, and the
  builder copies it to `app/guides.json`; a region without one shows "no
  emergency guides" there. Keep steps in plain words and re-check the sources
  when they change.

## Licensing

- **This repository's code** is MIT licensed. See [`LICENSE`](../LICENSE).
- **klauspost/compress** (BSD-3-Clause) unpacks the library's zstd
  compression inside the launcher.
- **Lucide icons** (ISC, some MIT from Feather) are copied into
  `viewer/js/icons.js` with their notice.
- **Map data** is © OpenStreetMap contributors under the ODbL. Attribution
  is shown on the map and start page and must stay. The road network is a
  derived database under the same licence.
- **Library content** keeps the licence of each source, mostly CC BY-SA for
  Wikimedia projects.
- **Documents** are only as redistributable as their publishers allow. Check
  before adding one to a region file, and prefer the publisher's own URL.
- Third-party notices are written to `licenses/` on every drive.

## A note on crisis information

Directions are an estimate from OpenStreetMap: no traffic, no closures, no
turn restrictions or barriers yet, and ferries without timetables. The route
panel says so every time. Follow road signs.

A drive is a snapshot. Maps, opening hours and official guidance go out of
date, and place data from OpenStreetMap is volunteer-maintained and can be
wrong or incomplete. The start page shows the build date. Rebuild drives
regularly, and treat official channels as the authority whenever they are
reachable.

## Contributing

Run `make test` before sending a change. The router, launcher, installer,
map files and pocket renderer use only the Go standard library, except for one zstd decoder
(klauspost/compress) in the library reader; the builder uses only the Python
standard library
and the Android app only the Android framework (it builds without Gradle:
`make android`). The desktop app is Electron with one `main.js` and no other
runtime dependencies; electron-builder packages it. Please keep it that way
unless there is a strong reason.
