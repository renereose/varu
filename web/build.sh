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
# GitHub Pages also refuses a site over 1 GB. The first country and the
# small files go in site/ (900 MB); every other country's parts go in data
# sites of its own, site-<region>/, site-<region>-2/, … (950 MB each),
# published as the Pages sites varu-<region>, varu-<region>-2, … beside it. A country's files.json lists its sites in "sites" (as
# ../varu-lv/ from site/) and, for a file not all in site/, says in "at"
# which one holds each part.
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
rm -rf "$site"
mkdir -p "$site"
site=$(cd "$site" && pwd) # go build below runs in launcher/
touch "$site/.nojekyll" # GitHub Pages: serve files as they are
cp "$here"/index.html "$here"/install.js "$here"/download.js "$here"/update.js "$here"/sw.js \
  "$here"/manifest.webmanifest "$here"/*.png "$site"/
mkdir "$site/live" && cp "$here/live.html" "$site/live/index.html" && cp "$here/live.html" "$site/404.html"
# Link previews need absolute URLs: https://<owner>.github.io/<repo>/, from the git remote.
url=$(git -C "$here" remote get-url origin | sed -E 's|\.git$||; s|^.*[:/]([^/]+)/([^/]+)$|https://\1.github.io/\2/|')
sed -i.bak "s|@SITE@|$url|g" "$site/index.html" "$site/live/index.html" "$site/404.html"
rm "$site/index.html.bak" "$site/live/index.html.bak" "$site/404.html.bak"
cp "$(go env GOROOT)/lib/wasm/wasm_exec.js" "$site"/
wasm="$site/varu.wasm.tmp"
# Reproducible: no build ID or VCS stamp, and the version goes in its own
# file, so unchanged Go code gives a byte-identical varu.wasm.
(cd "$here/../launcher" && GOOS=js GOARCH=wasm go build -trimpath -buildvcs=false -ldflags "-s -w -buildid=" -o "$wasm" .)
printf '%s\n' "$version" > "$site/version.tmp"

python3 - "$site" "$wasm" "$site/version.tmp" "$here/../regions" "$@" <<'EOF'
import glob, hashlib, json, os, shutil, sys, tomllib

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

# Small files all go in the main site, and the first country's parts; each
# other country's parts fill sites of its own, in file order.
small = sum(os.path.getsize(p) for p in walk(site) if not p.endswith(".tmp"))
small += sum(f["size"] for r in regions for f in r["files"] if f["size"] <= PART)
if small > MAIN:
    sys.exit(f"web: the small files alone come to {small / 1e6:.0f} MB, over the main site's {MAIN / 1e6:.0f} MB")
extra = [] # every data site's folder
for i, r in enumerate(regions):
    region = r["manifest"]["region"]
    room = [MAIN - small if i == 0 else 0] # index 0 is the main site
    k = 0
    for f in (f for f in r["files"] if f["size"] > PART):
        f["at"] = []
        for at in range(0, f["size"], PART):
            n = min(PART, f["size"] - at)
            while room[k] < n:
                k += 1
                if k == len(room):
                    room.append(DATA)
            room[k] -= n
            f["at"].append(k)
    if i == 0 and len(room) > 1:
        sys.exit(f"web: {region} must fit entirely in the main site, the first country: give it more room")
    names = [region + (f"-{n}" if n > 1 else "") for n in range(1, len(room))]
    r["sites"] = [""] + [f"../varu-{name}/" for name in names]
    r["dirs"] = [site] + [f"{site}-{name}" for name in names]
    for d in glob.glob(f"{site}-{region}") + glob.glob(f"{site}-{region}-[0-9]*"):
        shutil.rmtree(d)
    for d in r["dirs"][1:]:
        os.makedirs(d)
        open(os.path.join(d, ".nojekyll"), "w").close()
        extra.append(d)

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
                    part = f"{dest}.{i}" if k == 0 else os.path.join(r["dirs"][k], region, f"{rel}.{i}")
                    os.makedirs(os.path.dirname(part), exist_ok=True)
                    open(part, "wb").write(chunk)
        entry = {"path": rel, "size": size, "hash": digest.hexdigest()[:16], "parts": len(f.get("at", []))}
        if any(f.get("at", [])):
            entry["at"] = f["at"]
        files.append(entry)
    name = manifest.get("name", {})
    name = {k: v.split("–")[-1].strip() for k, v in (name.items() if isinstance(name, dict) else [("en", name)])}
    json.dump({"region": region, "name": name, "partSize": PART, "sites": r["sites"], "files": files},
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

for n, path in enumerate([site] + extra):
    print(f"web: {sum(os.path.getsize(p) for p in walk(path)) / 1e6:.0f} MB in {path}{'' if n else ' (the main site)'}")
EOF
