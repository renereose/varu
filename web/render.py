"""Fills in the site's own pages (web/index.html and web/install/index.html)
and writes them into the built site:

  python3 web/render.py <site> <site url> <version> <dist> <repo url>

- the shared parts (web/partials/);
- the download links, which point at the release's files (the names
  release.sh publishes), with their sizes from <dist> when it has them;
- the country tiles, from the site's data/regions.json;
- the version and date, when <version> is a release (vX.Y.Z);
- the landing page once more for each language, in /et/, /lv/, /lt/ and /fi/
  (English stays at the root): its text, title and description filled in
  from the strings in landing.js and site.js, so search engines read each
  language without running the scripts.
"""
import glob
import html
import json
import os
import re
import subprocess
import sys
import datetime

site, url, version, dist, repo = sys.argv[1:6]
here = os.path.dirname(os.path.abspath(__file__))


def read(*path):
    with open(os.path.join(here, *path), encoding="utf-8") as f:
        return f.read()


release = version if re.fullmatch(r"v\d+\.\d+\.\d+", version) else ""
built = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d") if release else ""


# The scripts' own string tables (SITE_STRINGS, LANG_NAMES, STRINGS), read with
# node so they are written only once: each is a const up to its closing "};".
tables = json.loads(subprocess.run(["node", "-e", """
const fs = require("fs");
const table = (file, name) => {
  const s = fs.readFileSync(file, "utf8");
  const from = s.indexOf(`const ${name} = `);
  return new Function(s.slice(from, s.indexOf("};\\n", from) + 2) + `; return ${name};`)();
};
console.log(JSON.stringify({
  site: table(process.argv[1], "SITE_STRINGS"), names: table(process.argv[1], "LANG_NAMES"), landing: table(process.argv[2], "STRINGS"),
}));
""", os.path.join(here, "site.js"), os.path.join(here, "landing.js")], capture_output=True, text=True, check=True).stdout)
langs = list(tables["names"])  # English first: it is the page at the root
LOCALES = {"en": "en_US", "et": "et_EE", "lv": "lv_LV", "lt": "lt_LT", "fi": "fi_FI"}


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
            f'href="@REPO@/releases/{"download/" + release if release else "latest/download"}/{name}"><svg class="i" aria-hidden="true"><use href="#i-download"/></svg>'
            f'<span data-t="get">Download</span><span class="sr"> {name}</span></a></li>')


regions = json.load(open(os.path.join(site, "data", "regions.json"), encoding="utf-8"))["regions"]
tiles = []
countries = []
for r in regions:
    manifest = json.load(open(os.path.join(site, "data", r["id"], "manifest.json"), encoding="utf-8"))
    code = manifest.get("country_code", "")
    countries.append(code)
    name = html.escape(r["name"].get("en", r["id"]))
    tiles.append(f'      <li><p class="cname" data-code="{code}">{name}</p>'
                 f'<p class="csize num" data-bytes="{r["size"]}">{size_text(r["size"])}</p></li>')

# Each country's name in each language, from the same Intl data landing.js asks
# the browser for, so the page says "Eesti" before any script runs.
country_names = json.loads(subprocess.run(["node", "-e", """
const [langs, codes] = process.argv.slice(1).map(JSON.parse);
console.log(JSON.stringify(Object.fromEntries(langs.map((lang) => [lang,
  Object.fromEntries(codes.map((code) => [code, new Intl.DisplayNames([lang], { type: "region" }).of(code)]))]))));
""", json.dumps(langs), json.dumps(countries)], capture_output=True, text=True, check=True).stdout)


def lang_url(code):
    return url if code == "en" else f"{url}{code}/"


def head_extras(code):
    """The page's links and data for search engines: the other languages, and what Varu is."""
    strings = tables["landing"][code]
    links = [f'<link rel="alternate" hreflang="{c}" href="{lang_url(c)}">' for c in langs]
    links.append(f'<link rel="alternate" hreflang="x-default" href="{url}">')
    app = {
        "@context": "https://schema.org", "@type": "SoftwareApplication", "name": "Varu",
        "applicationCategory": "UtilitiesApplication", "operatingSystem": "macOS, Windows, Linux, Android",
        "offers": {"@type": "Offer", "price": "0", "priceCurrency": "EUR"},
        "url": lang_url(code), "downloadUrl": f"{repo}/releases/latest", "inLanguage": code,
        "description": strings["metaDesc"], "image": f"{url}og.jpg",
    }
    if release:
        app["softwareVersion"] = release[1:]
    faq = {
        "@context": "https://schema.org", "@type": "FAQPage", "inLanguage": code,
        "mainEntity": [{"@type": "Question", "name": strings[f"faq{i}q"],
                        "acceptedAnswer": {"@type": "Answer", "text": strings[f"faq{i}a"]}} for i in range(1, 7)],
    }
    # "</" cannot end the script early.
    ld = [f'<script type="application/ld+json">{json.dumps(d, ensure_ascii=False).replace("</", "<\\/")}</script>' for d in (app, faq)]
    return "\n".join(links), "\n".join(ld)


def fill(text, code):
    """The page's own text in another language, as the scripts would put it there."""
    strings = {"t": tables["landing"][code], "s": tables["site"][code]}

    def words(m):
        return f"{m.group(1)}{html.escape(strings[m.group(3)][m.group(4)], quote=False)}{m.group(6)}"

    def label(m):
        attr = "alt" if m.group(1) == "ta" else "aria-label"
        value = html.escape(strings["s" if m.group(1) == "sl" else "t"][m.group(2)])
        return re.sub(rf'\b{attr}="[^"]*"', f'{attr}="{value}"', m.group(0), count=1)

    text = re.sub(r'(<p class="cname" data-code="(\w+)">)[^<]*', lambda m: m.group(1) + html.escape(country_names[code][m.group(2)]), text)
    text = re.sub(r'(<(\w+)\b[^<>]*\bdata-([ts])="(\w+)"[^<>]*>)(.*?)(</\2>)', words, text, flags=re.S)
    return re.sub(r'<\w+\b[^<>]*\bdata-(tl|ta|sl)="(\w+)"[^<>]*>', label, text)


# The shelter in each country's map pictures (web/img/map-*-<code>-*), by its name on the map.
SHELTER_SHOWN = {"lv": "Mākslas galerija", "lt": "Daugiabučio namo rūsiai", "fi": "Erottajan väestönsuoja"}


def page(template, root, code=None):
    text = read(*template)
    for key, part in (("SPRITE", "sprite.html"), ("NAV", "nav.html"), ("FOOTER", "footer.html")):
        text = text.replace(f"<!--@{key}@-->", read("partials", part).rstrip("\n"))
    text = text.replace("<!--@COUNTRIES@-->", "\n".join(tiles))
    text = text.replace("@DEB_AMD64_ROW@", deb_row("amd64", "Debian and Ubuntu · amd64"))
    text = text.replace("@DEB_ARM64_ROW@", deb_row("arm64", "Debian and Ubuntu · arm64"))
    if code:
        # The landing page: its language, its address, and for search engines its
        # title, description and links.
        if code != "en":
            text = fill(text, code)
        strings = tables["landing"][code]
        hreflangs, jsonld = head_extras(code)
        # In the footer, a link to each language's page (the script keeps them when it runs).
        links = "".join(f'<a href="{root}{"" if c == "en" else c + "/"}" lang="{c}" hreflang="{c}"' + (' aria-current="page"' if c == code else "") + f">{n}</a>"
                        for c, n in tables["names"].items())
        text = re.sub(r'(<div class="foot-langs"[^>]*>)</div>', lambda m: f"{m.group(1)}{links}</div>", text, count=1)
        for key, value in (("LANG", code), ("LOCALE", LOCALES[code]),
                           ("TITLE", strings["metaTitle"]), ("DESC", strings["metaDesc"]), ("OGDESC", strings["ogDesc"]),
                           ("OGALT", f'{strings["title"]} {strings["mapAlt"]}'), ("PAGE", lang_url(code))):
            text = text.replace(f"@{key}@", html.escape(value))
        # Directions and All shelters open that country's live map (Finland's shelter layer has its own id).
        region = {"en": "ee", "et": "ee"}.get(code, code)
        text = text.replace("@LIVEMAP@", f"{root}live/{region}/map.html").replace("@SHELTER@", "shelter-helsinki" if code == "fi" else "shelter")
        text = text.replace("@LANGPAGE@", "" if code == "en" else f' data-lang-page="{code}"')
        text = text.replace("@HREFLANGS@", hreflangs).replace("@JSONLD@", jsonld)
        # The country's own capital on its page (the English and Estonian ones show Tallinn).
        if code in ("lv", "lt", "fi"):
            text = re.sub(r"img/(map-(?:hero-m|hero|tile))-(light|dark)", rf"img/\1-{code}-\2", text)
            text = text.replace(">Kunstigalerii kelder<", f">{SHELTER_SHOWN[code]}<")
    for name, n in sizes.items():
        text = text.replace(f"@BYTES_{name}@", str(n)).replace(f"@SIZE_{name}@", size_text(n) if n else "")
    text = re.sub(r' · <span data-bytes="0"></span>', "", text)
    for key, value in (("HOME", "" if code else root), ("ROOT", root), ("REPO", repo), ("SITE", url), ("RELEASE", release), ("BUILT", built)):
        text = text.replace(f"@{key}@", value)
    left = re.findall(r"@[A-Z_]+@", text)
    if left:
        sys.exit(f"web: {template[-1]} still has {sorted(set(left))}")
    return text


pages = [(("install", "index.html"), "../", os.path.join(site, "install", "index.html"), None)]
for code in langs:
    folder = site if code == "en" else os.path.join(site, code)
    pages.append((("index.html",), "" if code == "en" else "../", os.path.join(folder, "index.html"), code))
for template, root, out, code in pages:
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        f.write(page(template, root, code))
print(f"web: pages for {release or 'a test build'}, download files from {dist}")
