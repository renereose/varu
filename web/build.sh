#!/bin/sh
# Builds the website and the web app from built drives, one per country:
#
#   sh web/build.sh site/ v0.1.12 build/ee build/lv …
#
# site/ then holds the website (index.html, and a page for each language in
# et/, lv/, lt/ and fi/), robots.txt and sitemap.xml, the install page
# (install/), its service worker, data/regions.json
# (the countries, the first the default) and data/<region>/ for each: the
# drive's app, manifest, map layers, map, road network and places (not the
# library), plus varu.wasm (the launcher compiled for the browser), each
# listed in files.json with its size and hash. The launcher is also at the
# site's root once, gzipped (varu.wasm.gz, named in regions.json) for Varu online.
#
# Files up to 4 MB stay in site/, on GitHub Pages. Larger ones (the map,
# roads, places, varu.wasm) go in site-r2/<region>/ in 48 MB parts (.0, .1,
# …), uploaded by web/publish.sh to the R2 bucket that web/data-worker.js
# serves at $VARU_DATA (the Worker's address; ../varu-r2/ for a local test
# server). files.json names that address in "sites" and, for a file in
# parts, says in "at" that each part is there. (sw.js reads a file up to 4
# MB whole from site/, so the limit is the same there.)
#
# The download buttons point at the release's files (Varu-macOS.dmg and so on);
# their sizes come from dist/ (VARU_DIST), when the release is built there.
#
# Serve site/ at any path, over HTTPS (or localhost).
set -eu
data=${VARU_DATA:-https://varu-data.renereose.workers.dev/}
usage="usage: sh web/build.sh <site> <version> <drive> [<drive> …]"
site=${1:?$usage}
version=${2:?$usage}
shift 2
[ $# -gt 0 ] || { echo "$usage" >&2; exit 1; }
here=$(cd "$(dirname "$0")" && pwd)
for drive; do
  [ -f "$drive/manifest.json" ] && [ -d "$drive/app" ] || { echo "web: $drive is not a built drive" >&2; exit 1; }
done

site=${site%/}
rm -rf "$site"
mkdir -p "$site"
site=$(cd "$site" && pwd) # go build below runs in launcher/
touch "$site/.nojekyll" # GitHub Pages: serve files as they are
# The site's own pages (index.html, install/index.html) are filled in at the
# end (render.py); what they share with the app comes from viewer/: tokens,
# fonts and the photos; the map pictures (img/map-*) are screenshots of the
# app's own map, kept in web/img/.
mkdir -p "$site/css" "$site/fonts" "$site/img" "$site/install"
cp "$here"/download.js "$here"/update.js "$here"/sw.js "$here"/site.js "$here"/landing.js \
  "$here"/manifest.webmanifest "$here"/*.png "$here"/og*.jpg "$site"/
cp "$here"/install/*.js "$site/install/"
cp "$here"/css/*.css "$here/../viewer/css/tokens.css" "$site/css/"
cp "$here"/../viewer/fonts/* "$site/fonts/"
cp "$here"/../viewer/img/books-* "$here"/../viewer/img/fridge-* "$here"/../viewer/img/usb-* "$here"/img/map-* "$site/img/"
mkdir "$site/live" && cp "$here/live.html" "$site/live/index.html" && cp "$here/live.html" "$site/404.html"
# The website's own domain, the one place it is named. GitHub Pages reads it
# from this CNAME file, so it has to be in the site: web/publish.sh replaces
# the whole gh-pages branch. Link previews need the absolute URL.
domain=varuapp.eu
printf '%s\n' "$domain" > "$site/CNAME"
url=https://$domain/
# IndexNow (Bing and others learn of changed pages at once, web/publish.sh):
# the key is public by design, the site has to show it at <key>.txt.
indexnow=75b1a4aedf93bf54238cd8472337350e
printf '%s\n' "$indexnow" > "$site/$indexnow.txt"
# The GitHub repository, from the git remote: the download buttons link to it.
repo=$(git -C "$here" remote get-url origin | sed -E 's|\.git$||; s|^.*[:/]([^/]+)/([^/]+)$|https://github.com/\1/\2|')
sed -i.bak "s|@SITE@|$url|g" "$site/live/index.html" "$site/404.html"
rm "$site/live/index.html.bak" "$site/404.html.bak"
cp "$(go env GOROOT)/lib/wasm/wasm_exec.js" "$site"/
wasm="$site/varu.wasm.tmp"
# Reproducible: no build ID or VCS stamp, and the version goes in its own
# file, so unchanged Go code gives a byte-identical varu.wasm.
(cd "$here/../launcher" && GOOS=js GOARCH=wasm go build -trimpath -buildvcs=false -ldflags "-s -w -buildid=" -o "$wasm" .)
printf '%s\n' "$version" > "$site/version.tmp"

python3 - "$site" "$wasm" "$site/version.tmp" "$here/../regions" "$data" "$@" <<'EOF'
import glob, gzip, hashlib, json, os, shutil, sys, tomllib

site, wasm, version, configs, data_url, *drives = sys.argv[1:]
PART = 48 * 1024 * 1024
SMALL = 4 * 1024 * 1024 # as in sw.js
MAIN = 900_000_000 # bytes; GitHub Pages allows 1 GB
r2 = f"{site}-r2"

def walk(top):
    for base, _, names in os.walk(top):
        yield from (os.path.join(base, n) for n in names)

# Each country's ISO code, from its region file: the web app lists it in a
# manifest with several countries, as the installer does (sw.js).
codes = {}
for config in glob.glob(os.path.join(configs, "*.toml")):
    with open(config, "rb") as f:
        data = tomllib.load(f)
    codes[data.get("id")] = data.get("country_code")

# Every drive's files first, so the parts can be placed before writing.
regions = []
for drive in drives:
    manifest = json.load(open(os.path.join(drive, "manifest.json")))
    sources = {}
    if "country_code" not in manifest and codes.get(manifest["region"]):
        manifest["country_code"] = codes[manifest["region"]]
        sources["manifest.json"] = os.path.join(site, f"manifest-{manifest['region']}.tmp")
        json.dump(manifest, open(sources["manifest.json"], "w"), ensure_ascii=False, indent=2)
    wanted = ["manifest.json"]
    for top in ("app", "pois"):
        wanted += [os.path.relpath(p, drive) for p in walk(os.path.join(drive, top)) if not os.path.basename(p).startswith(".")]
    for key in ("map", "routing", "places"):
        if manifest.get(key, {}).get("file"):
            wanted.append(manifest[key]["file"])
    # The drive's books that are in it (the handbooks), with their search index.
    for book in manifest.get("library", []):
        file = book.get("file", "")  # "library/<name>.zim"
        for rel in (file, os.path.splitext(file)[0] + ".search"):
            if rel.startswith("library/") and os.path.isfile(os.path.join(drive, rel)):
                wanted.append(rel)
    files = [{"path": r.replace(os.sep, "/"), "src": sources.get(r, os.path.join(drive, r))} for r in sorted(wanted)]
    files += [{"path": "varu.wasm", "src": wasm}, {"path": "version", "src": version}]
    for f in files:
        f["size"] = os.path.getsize(f["src"])
    regions.append({"manifest": manifest, "files": files})

# One gzipped copy of the launcher for Varu online (sw.js), by the hash of the
# raw one: every country shares it, and mtime=0 keeps it byte for byte the same.
raw = open(wasm, "rb").read()
engine = {"file": "varu.wasm.gz", "hash": hashlib.sha256(raw).hexdigest()[:16]}
packed = gzip.compress(raw, 9, mtime=0)
open(os.path.join(site, engine["file"]), "wb").write(packed)
engine["size"] = len(packed)

small = sum(os.path.getsize(p) for p in walk(site) if not p.endswith(".tmp"))
small += sum(f["size"] for r in regions for f in r["files"] if f["size"] <= SMALL)
if small > MAIN:
    sys.exit(f"web: the small files alone come to {small / 1e6:.0f} MB, over the main site's {MAIN / 1e6:.0f} MB")
shutil.rmtree(r2, ignore_errors=True)

listed = []
for r in regions:
    manifest = r["manifest"]
    region = manifest["region"]
    out = os.path.join(site, "data", region)
    files = []
    for f in r["files"]:
        rel, size = f["path"], f["size"]
        digest = hashlib.sha256()
        dest = os.path.join(out, rel)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(f["src"], "rb") as src:
            if size <= SMALL:
                data = src.read()
                digest.update(data)
                open(dest, "wb").write(data)
            else:
                for i in range(-(-size // PART)):
                    chunk = src.read(PART)
                    digest.update(chunk)
                    part = os.path.join(r2, region, f"{rel}.{i}")
                    os.makedirs(os.path.dirname(part), exist_ok=True)
                    open(part, "wb").write(chunk)
        entry = {"path": rel, "size": size, "hash": digest.hexdigest()[:16], "parts": 0 if size <= SMALL else -(-size // PART)}
        if entry["parts"]:
            entry["at"] = [1] * entry["parts"]
        files.append(entry)
    name = manifest.get("name", {})
    name = {k: v.split("–")[-1].strip() for k, v in (name.items() if isinstance(name, dict) else [("en", name)])}
    json.dump({"region": region, "name": name, "partSize": PART, "sites": ["", data_url], "files": files},
              open(os.path.join(out, "files.json"), "w"), ensure_ascii=False, indent=1)
    total = sum(f["size"] for f in files)
    listed.append({"id": region, "name": name, "languages": manifest.get("languages", []), "size": total,
                   "center": manifest.get("map", {}).get("center"), "bounds": manifest.get("map", {}).get("bounds")})
    print(f"web: {region}, {len(files)} files, {total / 1e6:.0f} MB")
json.dump({"engine": engine, "regions": listed}, open(os.path.join(site, "data", "regions.json"), "w"), ensure_ascii=False, indent=1)
os.remove(wasm)
os.remove(version)
for tmp in glob.glob(os.path.join(site, "manifest-*.tmp")):
    os.remove(tmp)

for path in (site, r2):
    print(f"web: {sum(os.path.getsize(p) for p in walk(path)) / 1e6:.0f} MB in {path}")
EOF

# The pages: the website and the installer, with the release's files and sizes.
python3 "$here/render.py" "$site" "$url" "$version" "${VARU_DIST:-$here/../dist}" "$repo"

# For search engines: everything but the apps' own files may be read, and the
# sitemap lists the pages, each with the same page in the other languages.
langs="en et lv lt fi"
{
  printf '%s\n' "User-agent: *" "Allow: /" "Disallow: /live/" "Disallow: /app/" "Disallow: /data/" "" "Sitemap: ${url}sitemap.xml"
} > "$site/robots.txt"
{
  printf '%s\n' '<?xml version="1.0" encoding="UTF-8"?>' '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">'
  for lang in $langs; do
    [ "$lang" = en ] && path= || path=$lang/
    printf '  <url>\n    <loc>%s%s</loc>\n' "$url" "$path"
    for other in $langs; do
      [ "$other" = en ] && opath= || opath=$other/
      printf '    <xhtml:link rel="alternate" hreflang="%s" href="%s%s"/>\n' "$other" "$url" "$opath"
    done
    printf '    <xhtml:link rel="alternate" hreflang="x-default" href="%s"/>\n  </url>\n' "$url"
  done
  printf '  <url>\n    <loc>%sinstall/</loc>\n  </url>\n</urlset>\n' "$url"
} > "$site/sitemap.xml"
