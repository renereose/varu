#!/bin/sh
# Builds the web app site from built drives, one per country:
#
#   sh web/build.sh site/ v0.1.12 build/ee build/lv …
#
# site/ then holds the install page, its service worker, data/regions.json
# (the countries, the first the default) and data/<region>/ for each: the
# drive's app, manifest, map layers, map, road network and places (not the
# library), plus varu.wasm (the launcher compiled for the browser). Files
# over 48 MB are split into parts (.0, .1, …) because GitHub Pages refuses
# files over 100 MB; files.json lists them with their sizes and hashes.
#
# GitHub Pages also refuses a site over 1 GB, so parts that do not fit in
# site/ (900 MB) go to site-data-1/, site-data-2/, … (950 MB each), which
# are published as the Pages sites varu-data-1, varu-data-2, … beside it:
# files.json's "sites" lists them as ../varu-data-N/ from site/, and "at"
# says which one holds each part of a file that is not all in site/. The
# small files are always in site/, and the first country entirely, so
# installs made before there were data sites keep updating.
#
# Serve site/ at any path, over HTTPS (or localhost), with the data sites
# beside it.
set -eu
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
rm -rf "$site" "$site"-data-*
mkdir -p "$site"
site=$(cd "$site" && pwd) # go build below runs in launcher/
touch "$site/.nojekyll" # GitHub Pages: serve files as they are
cp "$here"/index.html "$here"/install.js "$here"/download.js "$here"/update.js "$here"/sw.js \
  "$here"/manifest.webmanifest "$here"/*.png "$site"/
mkdir "$site/live" && cp "$here/live.html" "$site/live/index.html" && cp "$here/live.html" "$site/404.html"
cp "$(go env GOROOT)/lib/wasm/wasm_exec.js" "$site"/
wasm="$site/varu.wasm.tmp"
# Reproducible: no build ID or VCS stamp, and the version goes in its own
# file, so unchanged Go code gives a byte-identical varu.wasm.
(cd "$here/../launcher" && GOOS=js GOARCH=wasm go build -trimpath -buildvcs=false -ldflags "-s -w -buildid=" -o "$wasm" .)
printf '%s\n' "$version" > "$site/version.tmp"

python3 - "$site" "$wasm" "$site/version.tmp" "$here/../regions" "$@" <<'EOF'
import glob, hashlib, json, os, sys, tomllib

site, wasm, version, configs, *drives = sys.argv[1:]
PART = 48 * 1024 * 1024
MAIN, DATA = 900_000_000, 950_000_000 # bytes per site; GitHub Pages allows 1 GB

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
    files = [{"path": r.replace(os.sep, "/"), "src": sources.get(r, os.path.join(drive, r))} for r in sorted(wanted)]
    files += [{"path": "varu.wasm", "src": wasm}, {"path": "version", "src": version}]
    for f in files:
        f["size"] = os.path.getsize(f["src"])
    regions.append({"manifest": manifest, "files": files})

# Small files all go in the main site; then each part, in drive and file
# order, in the first site from the last one used that still has room.
used = [sum(os.path.getsize(p) for p in walk(site) if not p.endswith(".tmp"))]
used[0] += sum(f["size"] for r in regions for f in r["files"] if f["size"] <= PART)
if used[0] > MAIN:
    sys.exit(f"web: the small files alone come to {used[0] / 1e6:.0f} MB, over the main site's {MAIN / 1e6:.0f} MB")
k = 0
for r in regions:
    for f in (f for f in r["files"] if f["size"] > PART):
        f["at"] = []
        for at in range(0, f["size"], PART):
            n = min(PART, f["size"] - at)
            while used[k] + n > (MAIN if k == 0 else DATA):
                k += 1
                if k == len(used):
                    used.append(0)
            used[k] += n
            f["at"].append(k)
first = regions[0]
if any(k for f in first["files"] for k in f.get("at", [])):
    sys.exit(f"web: {first['manifest']['region']} must fit entirely in the main site, the first country: give it more room")

sites = [""] + [f"../varu-data-{n}/" for n in range(1, len(used))]
for n in range(1, len(used)):
    os.makedirs(f"{site}-data-{n}")
    open(os.path.join(f"{site}-data-{n}", ".nojekyll"), "w").close()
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
            if size <= PART:
                data = src.read()
                digest.update(data)
                open(dest, "wb").write(data)
            else:
                for i, k in enumerate(f["at"]):
                    chunk = src.read(PART)
                    digest.update(chunk)
                    part = f"{dest}.{i}" if k == 0 else os.path.join(f"{site}-data-{k}", region, f"{rel}.{i}")
                    os.makedirs(os.path.dirname(part), exist_ok=True)
                    open(part, "wb").write(chunk)
        entry = {"path": rel, "size": size, "hash": digest.hexdigest()[:16], "parts": len(f.get("at", []))}
        if any(f.get("at", [])):
            entry["at"] = f["at"]
        files.append(entry)
    name = manifest.get("name", {})
    name = {k: v.split("–")[-1].strip() for k, v in (name.items() if isinstance(name, dict) else [("en", name)])}
    json.dump({"region": region, "name": name, "partSize": PART, "sites": sites, "files": files},
              open(os.path.join(out, "files.json"), "w"), ensure_ascii=False, indent=1)
    total = sum(f["size"] for f in files)
    listed.append({"id": region, "name": name, "languages": manifest.get("languages", []), "size": total,
                   "center": manifest.get("map", {}).get("center"), "bounds": manifest.get("map", {}).get("bounds")})
    print(f"web: {region}, {len(files)} files, {total / 1e6:.0f} MB")
json.dump({"regions": listed}, open(os.path.join(site, "data", "regions.json"), "w"), ensure_ascii=False, indent=1)
os.remove(wasm)
os.remove(version)
for tmp in glob.glob(os.path.join(site, "manifest-*.tmp")):
    os.remove(tmp)

for n, path in enumerate([site] + [f"{site}-data-{n}" for n in range(1, len(used))]):
    print(f"web: {sum(os.path.getsize(p) for p in walk(path)) / 1e6:.0f} MB in {path}{'' if n else ' (the main site)'}")
EOF
