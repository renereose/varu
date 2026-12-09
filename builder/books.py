"""Varu books: the library's handbooks, built into one ZIM at release time.

    python3 -m builder.books --out DRIVE [--cache DIR] [--only ID]

Reads books/<id>/ (book.toml, <lang>.md, figures.toml), cuts the figures from
each source PDF, writes the pages and runs zim/cmd/varu-zim and varu-index.
Result: DRIVE/library/varu-books_<YYYY-MM>.zim and its .search. Needs Go,
pdfinfo and pdftoppm (poppler) and cwebp (libwebp).
"""

from __future__ import annotations

import argparse
import base64
import datetime
import hashlib
import html
import json
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import tomllib
from dataclasses import dataclass, field
from pathlib import Path

from .bookmd import FIGURE_ID, BookError, Document, check_translation, render
from .cli import default_cache
from .data import remove_older_editions
from .fetch import FetchError, download

DPI = 150
MAX_WIDTH = 1000
LOSSY_QUALITY = 60
TOOLS = {"go": "Go", "pdfinfo": "poppler", "pdftoppm": "poppler", "cwebp": "libwebp"}

# The wording of the page chrome, and the language's name on the shelf.
STRINGS = {
    "en": {
        "name": "English", "shelf": "Handbooks", "contents": "Contents", "previous": "Previous", "next": "Next",
        "source": "Source", "publisher": "Publisher", "year": "Year", "licence": "Licence", "original": "Original",
        "machine": "Machine translated from English", "show_original": "Show original",
        "callouts": {"WARNING": "WARNING", "CAUTION": "CAUTION", "NOTE": "NOTE"},
    },
    "et": {
        "name": "Eesti", "shelf": "Käsiraamatud", "contents": "Sisukord", "previous": "Eelmine", "next": "Järgmine",
        "source": "Allikas", "publisher": "Väljaandja", "year": "Aasta", "licence": "Litsents", "original": "Algallikas",
        "machine": "Masintõlge inglise keelest", "show_original": "Näita originaali",
        "callouts": {"WARNING": "HOIATUS", "CAUTION": "ETTEVAATUST", "NOTE": "MÄRKUS"},
    },
    "lv": {
        "name": "Latviešu", "shelf": "Rokasgrāmatas", "contents": "Saturs", "previous": "Iepriekšējā", "next": "Nākamā",
        "source": "Avots", "publisher": "Izdevējs", "year": "Gads", "licence": "Licence", "original": "Oriģināls",
        "machine": "Mašīntulkojums no angļu valodas", "show_original": "Rādīt oriģinālu",
        "callouts": {"WARNING": "BRĪDINĀJUMS", "CAUTION": "UZMANĪBU", "NOTE": "PIEZĪME"},
    },
    "lt": {
        "name": "Lietuvių", "shelf": "Vadovai", "contents": "Turinys", "previous": "Ankstesnis", "next": "Kitas",
        "source": "Šaltinis", "publisher": "Leidėjas", "year": "Metai", "licence": "Licencija", "original": "Originalas",
        "machine": "Mašininis vertimas iš anglų kalbos", "show_original": "Rodyti originalą",
        "callouts": {"WARNING": "ĮSPĖJIMAS", "CAUTION": "ATSARGIAI", "NOTE": "PASTABA"},
    },
    "fi": {
        "name": "Suomi", "shelf": "Käsikirjat", "contents": "Sisällys", "previous": "Edellinen", "next": "Seuraava",
        "source": "Lähde", "publisher": "Julkaisija", "year": "Vuosi", "licence": "Lisenssi", "original": "Alkuperäinen",
        "machine": "Konekäännös englannista", "show_original": "Näytä alkuperäinen",
        "callouts": {"WARNING": "VAROITUS", "CAUTION": "HUOMIO", "NOTE": "HUOMAUTUS"},
    },
}
ISO3 = {"en": "eng", "et": "est", "lv": "lav", "lt": "lit", "fi": "fin"}
LANG_ORDER = ("en", "et", "lv", "lt", "fi")  # the order of the shelf, the contents and the metadata


def in_order(langs) -> list[str]:
    return sorted(langs, key=lambda lg: (LANG_ORDER.index(lg) if lg in LANG_ORDER else len(LANG_ORDER), lg))
SHELF_NAME = "varu-books"
SHELF_TITLE = "Varu handbooks"


@dataclass
class Figure:
    id: str
    page: int
    box: tuple[float, float, float, float]
    line: int


@dataclass
class Book:
    id: str
    dir: Path
    meta: dict
    sha256: str
    figures: dict[str, Figure]
    texts: dict[str, str] = field(default_factory=dict)  # lang -> Markdown
    documents: dict[str, Document] = field(default_factory=dict)

    @property
    def title(self) -> str:
        return self.meta["title"]

    def title_in(self, lang: str) -> str:
        """The title for a language: its front matter's, else book.toml's."""
        doc = self.documents.get(lang)
        return (doc.title if doc and doc.title else None) or self.title

    def subtitle_in(self, lang: str) -> str | None:
        doc = self.documents.get(lang)
        return (doc.subtitle if doc and doc.subtitle else None) or self.meta.get("subtitle")


def line_of(text: str, key: str) -> int:
    """The line a key is written on, or 1."""
    return next((n for n, line in enumerate(text.split("\n"), start=1) if re.match(rf"\s*\[?\[?{re.escape(key)}\b", line)), 1)


def load_book(directory: Path) -> Book:
    """Read and check books/<id>/book.toml, figures.toml and the language files."""
    book_id = directory.name
    where = f"books/{book_id}/book.toml"
    raw = (directory / "book.toml").read_text(encoding="utf-8") if (directory / "book.toml").is_file() else None
    if raw is None:
        raise BookError(f"{where}: missing")
    try:
        meta = tomllib.loads(raw)
    except tomllib.TOMLDecodeError as err:
        raise BookError(f"{where}: {err}") from err
    source = meta.get("source", {})
    for key, value in (("title", meta.get("title")), ("licence", meta.get("licence")),
                       ("source.url", source.get("url")), ("source.sha256", source.get("sha256"))):
        if not isinstance(value, str) or not value.strip():
            raise BookError(f"{where}:{line_of(raw, key.split('.')[-1])}: {key} is missing; every book names its licence and source")
    if not re.fullmatch(r"[0-9a-f]{64}", source["sha256"].lower()):
        raise BookError(f"{where}:{line_of(raw, 'sha256')}: source.sha256 is not a SHA-256 hex digest")
    if not re.fullmatch(r"https?://\S+", source["url"]):
        raise BookError(f"{where}:{line_of(raw, 'url')}: source.url must be an http or https address")
    if not isinstance(meta.get("order", 0), int):
        raise BookError(f"{where}:{line_of(raw, 'order')}: order must be a whole number")
    if not FIGURE_ID.match(book_id):
        raise BookError(f"books/{book_id}: the folder name may only have letters, digits, dot, dash and underscore")

    book = Book(book_id, directory, meta, source["sha256"].lower(), load_figures(directory))
    for path in sorted(directory.glob("*.md")):
        book.texts[path.stem] = path.read_text(encoding="utf-8")
    if "en" not in book.texts:
        raise BookError(f"books/{book_id}/en.md: missing; the English text is the original")
    for lang in book.texts:
        if lang not in STRINGS:
            raise BookError(f"books/{book_id}/{lang}.md:1: no page wording for language {lang!r}; add it to STRINGS in builder/books.py")
    for lang in in_order(book.texts):
        if lang != "en":
            check_translation(book.texts["en"], book.texts[lang], f"books/{book_id}/{lang}.md", f"books/{book_id}/en.md")
    return book


def load_figures(directory: Path) -> dict[str, Figure]:
    where = f"books/{directory.name}/figures.toml"
    path = directory / "figures.toml"
    if not path.is_file():
        return {}
    raw = path.read_text(encoding="utf-8")
    try:
        entries = tomllib.loads(raw).get("figure", [])
    except tomllib.TOMLDecodeError as err:
        raise BookError(f"{where}: {err}") from err
    figures: dict[str, Figure] = {}
    for n, entry in enumerate(entries):
        row = [i for i, line in enumerate(raw.split("\n"), start=1) if line.strip() == "[[figure]]"][n]
        fid, page, box = entry.get("id"), entry.get("page"), entry.get("box")
        if not isinstance(fid, str) or not FIGURE_ID.match(fid):
            raise BookError(f"{where}:{row}: figure id missing or not letters, digits, dot, dash and underscore")
        if fid in figures:
            raise BookError(f"{where}:{row}: figure {fid!r} appears twice")
        if not isinstance(page, int) or isinstance(page, bool) or page < 1:
            raise BookError(f"{where}:{row}: figure {fid!r}: page must be a whole number from 1")
        numbers = isinstance(box, list) and len(box) == 4 and all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in box)
        if not numbers or not (box[0] < box[2] and box[1] < box[3]) or min(box) < 0:
            raise BookError(f"{where}:{row}: figure {fid!r}: box must be [x0, y0, x1, y1] with x0 < x1 and y0 < y1")
        figures[fid] = Figure(fid, page, tuple(float(v) for v in box), row)
    return figures


# ------------------------------------------------------------ figures -------


def run(command: list[str], what: str) -> subprocess.CompletedProcess:
    result = subprocess.run(command, capture_output=True, text=True)
    if result.returncode != 0:
        raise FetchError(f"{what} failed: {result.stderr.strip() or result.stdout.strip()}")
    return result


def page_sizes(pdf: Path) -> dict[int, tuple[float, float]]:
    """Each page's size in points as it is drawn (turned pages swapped), from pdfinfo."""
    out = run(["pdfinfo", "-f", "1", "-l", "100000", str(pdf)], f"pdfinfo {pdf.name}").stdout
    sizes: dict[int, tuple[float, float]] = {}
    for m in re.finditer(r"^Page\s+(\d+) size:\s+([\d.]+) x ([\d.]+) pts", out, re.M):
        sizes[int(m[1])] = (float(m[2]), float(m[3]))
    for m in re.finditer(r"^Page\s+(\d+) rot:\s+(\d+)", out, re.M):
        if int(m[2]) % 180:
            sizes[int(m[1])] = sizes[int(m[1])][::-1]
    if not sizes:  # one size line for the whole file
        m = re.search(r"^Page size:\s+([\d.]+) x ([\d.]+) pts", out, re.M)
        pages = re.search(r"^Pages:\s+(\d+)", out, re.M)
        if m and pages:
            sizes = {n: (float(m[1]), float(m[2])) for n in range(1, int(pages[1]) + 1)}
    return sizes


def check_boxes(book: Book, pdf: Path, ids: set[str]) -> None:
    sizes = page_sizes(pdf)
    for fid in sorted(ids):
        fig = book.figures[fid]
        where = f"books/{book.id}/figures.toml:{fig.line}"
        if fig.page not in sizes:
            raise BookError(f"{where}: figure {fid!r}: the source has no page {fig.page}")
        width, height = sizes[fig.page]
        if fig.box[2] > width + 0.01 or fig.box[3] > height + 0.01:
            raise BookError(f"{where}: figure {fid!r}: box {list(fig.box)} is outside page {fig.page} ({width:g} x {height:g} points)")


def webp_size(data: bytes) -> tuple[int, int]:
    """Width and height from a WebP file's header."""
    if data[:4] != b"RIFF" or data[8:12] != b"WEBP":
        raise FetchError("cwebp wrote something that is not a WebP file")
    kind = data[12:16]
    if kind == b"VP8 ":
        width, height = struct.unpack_from("<HH", data, 26)
        return width & 0x3FFF, height & 0x3FFF
    if kind == b"VP8L":
        bits = struct.unpack_from("<I", data, 21)[0]
        return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
    if kind == b"VP8X":
        return int.from_bytes(data[24:27], "little") + 1, int.from_bytes(data[27:30], "little") + 1
    raise FetchError("cwebp wrote a WebP file in a form this builder does not read")


def render_figure(pdf: Path, fig: Figure, work: Path) -> bytes:
    """The figure's crop at 150 dpi, at most 1000 px wide, as the smaller of lossless and lossy WebP."""
    scale = DPI / 72
    x, y = int(fig.box[0] * scale), int(fig.box[1] * scale)
    w, h = -int(-fig.box[2] * scale // 1) - x, -int(-fig.box[3] * scale // 1) - y
    stem = work / "crop"
    run(["pdftoppm", "-png", "-singlefile", "-r", str(DPI), "-f", str(fig.page), "-l", str(fig.page),
         "-x", str(x), "-y", str(y), "-W", str(w), "-H", str(h), str(pdf), str(stem)], f"pdftoppm figure {fig.id!r}")
    png = stem.with_suffix(".png")
    best = None
    for name, flags in (("lossless", ["-lossless", "-z", "9"]), ("lossy", ["-q", str(LOSSY_QUALITY)])):
        out = work / f"{name}.webp"
        resize = ["-resize", str(MAX_WIDTH), "0"] if w > MAX_WIDTH else []
        run(["cwebp", "-quiet", *flags, *resize, str(png), "-o", str(out)], f"cwebp figure {fig.id!r}")
        data = out.read_bytes()
        if best is None or len(data) < len(best):
            best = data
    return best


def figure_files(book: Book, pdf: Path, ids: set[str], cache: Path) -> dict[str, Path]:
    """Cached WebP files for the figures, keyed by source hash, page and box."""
    folder = cache / "figures"
    folder.mkdir(parents=True, exist_ok=True)
    files = {}
    with tempfile.TemporaryDirectory(dir=folder) as scratch:
        for fid in sorted(ids):
            fig = book.figures[fid]
            key = hashlib.sha256(f"{book.sha256}|{fig.page}|{fig.box}|{DPI}|{MAX_WIDTH}|{LOSSY_QUALITY}".encode()).hexdigest()[:24]
            path = folder / f"{key}.webp"
            if not path.is_file():
                data = render_figure(pdf, fig, Path(scratch))
                path.with_suffix(".part").write_bytes(data)
                path.with_suffix(".part").replace(path)
            files[fid] = path
    return files


# -------------------------------------------------------------- pages -------


def page(lang: str, title: str, body: str, css: str, banner: str = "") -> str:
    return (f'<!doctype html>\n<html lang="{lang}">\n<head>\n<meta charset="utf-8">\n'
            '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
            f'<title>{html.escape(title)}</title>\n<link rel="stylesheet" href="{css}">\n</head>\n'
            f"<body>\n{banner}<main>\n{body}</main>\n</body>\n</html>\n")


def banner(book: Book, lang: str, path: str, depth: int) -> str:
    """The machine translation line, when the language file says so."""
    if not book.documents[lang].machine:
        return ""
    s = STRINGS[lang]
    return (f'<p class="machine">{s["machine"]} · '
            f'<a href="{"../" * depth}en/{book.id}/{path}" hreflang="en">{s["show_original"]}</a></p>\n')


def contents_page(book: Book, lang: str) -> str:
    s, doc, meta = STRINGS[lang], book.documents[lang], book.meta
    title, subtitle = book.title_in(lang), book.subtitle_in(lang)
    parts = [f'<p class="back"><a href="../../index.html">← {s["shelf"]}</a></p>\n<h1>{html.escape(title)}</h1>\n']
    if subtitle:
        parts.append(f'<p class="subtitle">{html.escape(subtitle)}</p>\n')
    parts.append(doc.intro)
    parts.append(f'<nav class="contents" aria-label="{s["contents"]}">\n<h2>{s["contents"]}</h2>\n<ol>\n')
    for n, chapter in enumerate(doc.chapters, start=1):
        parts.append(f'<li><a href="{n}.html">{html.escape(chapter.title)}</a></li>\n')
    parts.append("</ol>\n</nav>\n")
    rows = [(s["publisher"], html.escape(str(meta["publisher"]))) if meta.get("publisher") else None,
            (s["year"], html.escape(str(meta["year"]))) if meta.get("year") else None,
            (s["licence"], html.escape(meta["licence"])),
            (s["original"], f'<a href="{html.escape(meta["source"]["url"])}">{html.escape(meta["source"]["url"])}</a>')]
    parts.append(f'<section class="source">\n<h2>{s["source"]}</h2>\n<dl>\n')
    parts.extend(f"<dt>{label}</dt><dd>{value}</dd>\n" for label, value in filter(None, rows))
    parts.append("</dl>\n</section>\n")
    return page(lang, title, "".join(parts), "../../book.css", banner(book, lang, "index.html", 2))


def chapter_page(book: Book, lang: str, n: int) -> str:
    s, doc = STRINGS[lang], book.documents[lang]
    chapter = doc.chapters[n - 1]
    pager = ['<nav class="pager">']
    pager.append(f'<a rel="prev" href="{n - 1}.html">← {s["previous"]}</a>' if n > 1 else "<span></span>")
    pager.append(f'<a href="index.html">{s["contents"]}</a>')
    pager.append(f'<a rel="next" href="{n + 1}.html">{s["next"]} →</a>' if n < len(doc.chapters) else "<span></span>")
    pager.append("</nav>\n")
    title = book.title_in(lang)
    body = (f'<header class="top"><a href="index.html">← {html.escape(title)}</a></header>\n'
            f'{chapter.html}{"".join(pager)}')
    return page(lang, f"{chapter.title} – {title}", body, "../../book.css", banner(book, lang, f"{n}.html", 2))


# Opens the shelf in Varu's language (same keys as pref() in the viewer's common.js):
# that language's section first, its word for "Handbooks" as the heading.
SHELF_SCRIPT = """<script>
(function () {
  var m = document.cookie.match(/(?:^|; )varu_lang=([^;]*)/), lang = m && m[1];
  try { lang = lang || localStorage.getItem("varu.lang"); } catch (e) {}
  lang = (lang || navigator.language || "").slice(0, 2).toLowerCase();
  var sections = document.querySelectorAll("section[lang]");
  for (var i = 0; i < sections.length; i++) {
    if (sections[i].lang !== lang) continue;
    sections[i].parentNode.insertBefore(sections[i], sections[0]);
    document.querySelector("h1").textContent = sections[i].getAttribute("data-shelf");
    document.documentElement.lang = lang;
  }
})();
</script>
"""


def shelf_page(books: list[Book]) -> str:
    parts = [f'<h1>{STRINGS["en"]["shelf"]}</h1>\n']
    # book.toml's "order" puts a book ahead (First Aid first); the rest follow by folder name
    books = sorted(books, key=lambda b: ("order" not in b.meta, b.meta.get("order", 0), b.id))
    for lang in in_order({lang for b in books for lang in b.documents}):
        parts.append(f'<section lang="{lang}" data-shelf="{STRINGS[lang]["shelf"]}">\n<h2>{STRINGS[lang]["name"]}</h2>\n<ul class="shelf">\n')
        for book in books:
            if lang in book.documents:
                subtitle = book.subtitle_in(lang)
                sub = f"<span>{html.escape(subtitle)}</span>" if subtitle else ""
                parts.append(f'<li><a href="{lang}/{book.id}/index.html"><strong>{html.escape(book.title_in(lang))}</strong>{sub}</a></li>\n')
        parts.append("</ul>\n</section>\n")
    return page("en", STRINGS["en"]["shelf"], "".join(parts) + SHELF_SCRIPT, "book.css")


def write_site(books: list[Book], site: Path, css: Path, figures: dict[str, dict[str, Path]]) -> None:
    """The staging folder: the section 7 layout."""
    site.mkdir(parents=True, exist_ok=True)
    (site / "index.html").write_text(shelf_page(books), encoding="utf-8")
    shutil.copyfile(css, site / "book.css")
    for book in books:
        for lang, doc in book.documents.items():
            folder = site / lang / book.id
            folder.mkdir(parents=True, exist_ok=True)
            (folder / "index.html").write_text(contents_page(book, lang), encoding="utf-8")
            for n in range(1, len(doc.chapters) + 1):
                (folder / f"{n}.html").write_text(chapter_page(book, lang, n), encoding="utf-8")
        for fid, path in figures.get(book.id, {}).items():
            (site / "img" / book.id).mkdir(parents=True, exist_ok=True)
            shutil.copyfile(path, site / "img" / book.id / f"{fid}.webp")


def render_book(book: Book, sizes: dict[str, tuple[int, int]] | None) -> set[str]:
    """Render every language file into book.documents; return the figure ids used.

    With sizes None only the figures' existence is checked (every image counts as 1 x 1).
    """
    used: set[str] = set()

    def lookup(fid: str):
        if fid not in book.figures:
            return None
        used.add(fid)
        return sizes[fid] if sizes else (1, 1)

    for lang, text in book.texts.items():
        where = f"books/{book.id}/{lang}.md"
        doc = render(text, where, lookup, lambda fid: f"../../img/{book.id}/{fid}.webp", STRINGS[lang]["callouts"])
        if doc.lang != lang:
            raise BookError(f"{where}:2: front matter lang {doc.lang!r} does not match the file name")
        if not doc.chapters:
            raise BookError(f"{where}: no chapters: start each one with a # heading")
        book.documents[lang] = doc
    return used


def meta_json(books: list[Book], today: datetime.date) -> dict:
    langs = in_order({lang for b in books for lang in b.documents})
    return {
        "Name": SHELF_NAME, "Title": SHELF_TITLE, "Language": ",".join(ISO3[lg] for lg in langs),
        "Creator": "Varu", "Publisher": "Varu", "Date": today.isoformat(),
        "Description": "Practical handbooks from public-domain sources, set for reading on a phone: "
                       + ", ".join(b.title for b in books),
    }


# -------------------------------------------------------------- build -------


def book_folders(repo: Path) -> list[Path]:
    root = repo / "books"
    return sorted(p for p in root.iterdir() if (p / "book.toml").is_file()) if root.is_dir() else []


def shelf_languages(repo: Path) -> str:
    """The shelf's Language metadata: every language of every book, English first."""
    langs = {lang for folder in book_folders(repo) for lang in load_book(folder).texts}
    return ",".join(ISO3[lg] for lg in in_order(langs))


def build(repo: Path, out: Path, cache: Path, only: str | None = None, log=print,
          today: datetime.date | None = None) -> Path:
    for tool, package in TOOLS.items():
        if shutil.which(tool) is None:
            raise FetchError(f"{tool} is needed to build the books ({package}); install it and run again")
    if not (repo / "zim" / "cmd" / "varu-zim" / "main.go").is_file():
        raise FetchError("zim/cmd/varu-zim is missing: the ZIM writer is not part of this checkout")
    root = repo / "books"
    folders = book_folders(repo)
    if only:
        folders = [p for p in folders if p.name == only]
        if not folders:
            raise BookError(f"books/{only}: no such book")
    if not folders:
        raise BookError("books/: no books found")
    today = today or datetime.date.today()
    books = [load_book(p) for p in folders]

    work = cache / "books"
    work.mkdir(parents=True, exist_ok=True)
    figures: dict[str, dict[str, Path]] = {}
    for book in books:
        used = render_book(book, None)
        pdf = download(book.meta["source"]["url"], work / "pdf" / f"{book.id}_{book.sha256[:12]}.pdf",
                       integrity="sha256-" + base64.b64encode(bytes.fromhex(book.sha256)).decode(), log=log)
        check_boxes(book, pdf, set(book.figures))
        figures[book.id] = figure_files(book, pdf, used, work)
        sizes = {fid: webp_size(path.read_bytes()) for fid, path in figures[book.id].items()}
        render_book(book, sizes)
        log(f"{book.id}: {sum(len(d.chapters) for d in book.documents.values())} chapters, {len(used)} figures")

    name = f"varu-books_{today:%Y-%m}.zim"
    library = out / "library"
    library.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=work) as scratch:
        scratch = Path(scratch)
        write_site(books, scratch / "site", root / "book.css", figures)
        (scratch / "meta.json").write_text(json.dumps(meta_json(books, today), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        built = scratch / name
        zim = repo / "zim"
        for command in (["go", "run", "./cmd/varu-zim", "-in", str(scratch / "site"), "-out", str(built), "-main", "index.html",
                         "-meta", str(scratch / "meta.json"), "-illustration", str(root / "icon-48.png")],
                        ["go", "run", "./cmd/varu-index", "-zim", str(built), "-out", str(built.with_suffix(".search"))]):
            if subprocess.run(command, cwd=zim).returncode != 0:
                raise FetchError(f"{command[2]} failed")
        if not built.is_file() or not built.with_suffix(".search").is_file():
            raise FetchError("the ZIM writer finished without writing the book")
        # Through temp names beside the target: a failure leaves nothing half-written.
        for suffix in (".search", ".zim"):
            shutil.copyfile(built.with_suffix(suffix), library / f"{built.stem}{suffix}.part")
        # The index first: a book without its index only costs a rebuild on the device.
        for suffix in (".search", ".zim"):
            (library / f"{built.stem}{suffix}.part").replace(library / f"{built.stem}{suffix}")
    for old in remove_older_editions(library, name):
        log(f"removing older edition {old}")
    log(f"wrote {name} ({(library / name).stat().st_size / 1e6:.1f} MB)")
    return library / name


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python3 -m builder.books", description=__doc__.split("\n")[0])
    parser.add_argument("--out", required=True, type=Path, help="the drive to write library/varu-books_<YYYY-MM>.zim to")
    parser.add_argument("--cache", type=Path, default=default_cache(),
                        help="where source PDFs and figures are kept between releases (default: %(default)s)")
    parser.add_argument("--only", metavar="ID", help="build one book only (the shelf then has only that book)")
    args = parser.parse_args(argv)
    repo = Path(__file__).resolve().parent.parent
    try:
        build(repo, args.out.resolve(), args.cache.resolve(), args.only)
    except (BookError, FetchError, OSError) as err:
        print(f"error: {err}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
