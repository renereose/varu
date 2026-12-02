"""Fills in the site's own pages (web/index.html and web/install/index.html)
and writes them into the built site:

  python3 web/render.py <site> <site url> <version> <dist>

- the shared parts (web/partials/) and the map picture of the app's start
  page (viewer/index.html);
- the download links, which point at the release's files (the names
  release.sh publishes), with their sizes from <dist> when it has them;
- the country tiles, from the site's data/regions.json;
- the version and date, when <version> is a release (vX.Y.Z).
"""
import glob
import html
import json
import os
import re
import sys
import datetime

site, url, version, dist = sys.argv[1:5]
here = os.path.dirname(os.path.abspath(__file__))
viewer = os.path.join(here, "..", "viewer")


def read(*path):
    with open(os.path.join(here, *path), encoding="utf-8") as f:
        return f.read()


# https://<owner>.github.io/<repo>/  ->  https://github.com/<owner>/<repo>
m = re.match(r"https://([^.]+)\.github\.io/([^/]+)/?$", url)
repo = f"https://github.com/{m.group(1)}/{m.group(2)}" if m else url.rstrip("/")
release = version if re.fullmatch(r"v\d+\.\d+\.\d+", version) else ""
built = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d") if release else ""


def size_text(n):
    if n < 1e7:
        return f"{n / 1e6:.1f} MB"
    if n < 1e9:
        return f"{round(n / 1e6)} MB"
    return f"{n / 1e9:.1f} GB"


# The release's files, as release.sh publishes them.
files = ["Varu-macOS.dmg", "Varu-Setup-Windows.exe", "Varu-Windows.exe", "Varu-Linux-x86_64.AppImage", "Varu-Linux-arm64.AppImage", "Varu.apk"]


def deb(arch):
    if release:
        return f"varu_{release[1:]}_{arch}.deb"
    found = sorted(glob.glob(os.path.join(dist, f"varu_*_{arch}.deb")))
    return os.path.basename(found[0]) if found else ""


debs = {"amd64": deb("amd64"), "arm64": deb("arm64")}
sizes = {}
for name in files + [d for d in debs.values() if d]:
    path = os.path.join(dist, name)
    sizes[name] = os.path.getsize(path) if os.path.isfile(path) else 0


def deb_row(arch, title):
    name = debs[arch]
    if not name:
        return ""
    return (f'            <li class="file"><div><p class="fname">{title}</p><p class="fmeta num"><span>{name}</span> · '
            f'<span data-bytes="@BYTES_{name}@">@SIZE_{name}@</span></p></div>\n'
            f'              <a class="btn btn-secondary btn-sm get" data-file="{name}" data-bytes="@BYTES_{name}@" '
            f'href="@REPO@/releases/latest/download/{name}"><svg class="i" aria-hidden="true"><use href="#i-download"/></svg>'
            f'<span data-t="get">Download</span><span class="sr"> {name}</span></a></li>')


# The map picture is the app's own (viewer/index.html), so both look alike.
with open(os.path.join(viewer, "index.html"), encoding="utf-8") as f:
    art = re.search(r'<svg class="map-art".*?</svg>', f.read(), re.S).group(0)

regions = json.load(open(os.path.join(site, "data", "regions.json"), encoding="utf-8"))["regions"]
tiles = []
for r in regions:
    manifest = json.load(open(os.path.join(site, "data", r["id"], "manifest.json"), encoding="utf-8"))
    code = manifest.get("country_code", "")
    name = html.escape(r["name"].get("en", r["id"]))
    tiles.append(f'      <li><p class="cname" data-code="{code}">{name}</p>'
                 f'<p class="csize num" data-bytes="{r["size"]}">{size_text(r["size"])}</p></li>')


def page(template, root):
    text = read(*template)
    for key, part in (("SPRITE", "sprite.html"), ("NAV", "nav.html"), ("FOOTER", "footer.html")):
        text = text.replace(f"<!--@{key}@-->", read("partials", part).rstrip("\n"))
    text = text.replace("<!--@MAPART@-->", art).replace("<!--@COUNTRIES@-->", "\n".join(tiles))
    text = text.replace("@DEB_AMD64_ROW@", deb_row("amd64", "Debian and Ubuntu · amd64"))
    text = text.replace("@DEB_ARM64_ROW@", deb_row("arm64", "Debian and Ubuntu · arm64"))
    for name, n in sizes.items():
        text = text.replace(f"@BYTES_{name}@", str(n)).replace(f"@SIZE_{name}@", size_text(n) if n else "")
    text = re.sub(r' · <span data-bytes="0"></span>', "", text)
    for key, value in (("ROOT", root), ("REPO", repo), ("SITE", url), ("RELEASE", release), ("BUILT", built)):
        text = text.replace(f"@{key}@", value)
    left = re.findall(r"@[A-Z_]+@", text)
    if left:
        sys.exit(f"web: {template[-1]} still has {sorted(set(left))}")
    return text


for template, root, out in (
    (("index.html",), "", os.path.join(site, "index.html")),
    (("install", "index.html"), "../", os.path.join(site, "install", "index.html")),
):
    with open(out, "w", encoding="utf-8") as f:
        f.write(page(template, root))
print(f"web: pages for {release or 'a test build'}, download files from {dist}")
