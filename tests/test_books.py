"""Varu books tests: the Markdown subset, the pages, and figure rendering.

Standard library only: python3 -m unittest discover -s tests
"""

from __future__ import annotations

import contextlib
import datetime
import hashlib
import importlib.util
import io
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO))

from builder import books  # noqa: E402
from builder.bookmd import BookError, render  # noqa: E402
from builder.config import parse_region  # noqa: E402
from builder.context import Context  # noqa: E402
from builder.data import step_books  # noqa: E402
from builder.manifest import step_manifest  # noqa: E402

FRONT = '+++\nlang = "en"\n+++\n'


def doc(text: str, figures: dict | None = None, front: str = FRONT):
    known = figures if figures is not None else {"2-1": (400, 300)}
    return render(front + text, "books/t/en.md", known.get, lambda fid: f"../../img/t/{fid}.webp")


def tiny_pdf(width: int = 200) -> bytes:
    """A one-page PDF, `width` x 100 points, with a black rectangle at 20,20 to 120,60."""
    stream = b"0 0 0 rg 20 40 100 40 re f"  # PDF origin is bottom left: y 40..80 is 20..60 from the top
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %d 100] /Contents 4 0 R >>" % width,
        b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream",
    ]
    out, offsets = bytearray(b"%PDF-1.4\n"), []
    for n, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % n + body + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1)
    out += b"".join(b"%010d 00000 n \n" % o for o in offsets)
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objects) + 1, xref)
    return bytes(out)


class RendererTest(unittest.TestCase):
    def test_chapters_and_introduction(self):
        d = doc("Intro text.\n\n# One\nFirst\nparagraph.\n\n## Part A\nText\n\n### Part A\nMore\n\n# Two\nSecond.\n")
        self.assertEqual("<p>Intro text.</p>\n", d.intro)
        self.assertEqual(["One", "Two"], [c.title for c in d.chapters])
        one = d.chapters[0].html
        self.assertIn("<h1>One</h1>", one)
        self.assertIn("<p>First paragraph.</p>", one)
        self.assertIn('<h2 id="part-a">Part A</h2>', one)
        self.assertIn('<h3 id="part-a-2">Part A</h3>', one)
        self.assertNotIn("Second", one)

    def test_front_matter(self):
        self.assertTrue(doc("# A\nx\n", front='+++\nlang = "et"\nmachine = true\n+++\n').machine)
        with self.assertRaisesRegex(BookError, r"books/t/en.md:3: unknown front matter key 'author'"):
            doc("# A\n", front='+++\nlang = "en"\nauthor = "x"\n+++\n')

    def test_nested_lists(self):
        h = doc("# A\n- one\n- two\n    - inner\n    - inner two\n- three\n\n1. first\n2. second\n").chapters[0].html
        self.assertIn("<ul>\n<li>one</li>\n<li>two\n<ul>\n<li>inner</li>\n<li>inner two</li>\n</ul>\n</li>\n<li>three</li>\n</ul>", h)
        self.assertIn("<ol>\n<li>first</li>\n<li>second</li>\n</ol>", h)

    def test_table(self):
        h = doc("# A\n| Dose | Age |\n|---|---|\n| 5 ml | **adult** |\n").chapters[0].html
        self.assertIn('<div class="table"><table>', h)
        self.assertIn("<th>Dose</th><th>Age</th>", h)
        self.assertIn("<td>5 ml</td><td><strong>adult</strong></td>", h)

    def test_callouts_and_quotes(self):
        h = doc("# A\n> **WARNING** Do not move\n> the casualty.\n\n> **NOTE** Fine.\n\n> Just a quote.\n").chapters[0].html
        self.assertIn('<aside class="warning">\n<p><strong>WARNING</strong> Do not move the casualty.</p>\n</aside>', h)
        self.assertIn('<aside class="note">', h)
        self.assertIn("<blockquote>\n<p>Just a quote.</p>\n</blockquote>", h)
        self.assertIn('<aside class="caution">', doc("# A\n> **CAUTION** Hot.\n").chapters[0].html)

    def test_figure(self):
        h = doc("# A\n![Figure 2-1. Opening the *airway*](fig:2-1)\n").chapters[0].html
        self.assertIn('<figure><img src="../../img/t/2-1.webp" alt="Figure 2-1. Opening the airway" '
                      'width="400" height="300" loading="lazy"><figcaption>Figure 2-1. Opening the <em>airway</em></figcaption></figure>', h)

    def test_missing_figure_names_book_and_line(self):
        with self.assertRaisesRegex(BookError, r"books/t/en.md:6: figure '9-9' is not in figures.toml"):
            doc("# A\ntext\n![x](fig:9-9)\n")

    def test_escaping(self):
        h = doc('# A <b>\n<script>alert("x")</script> & **<i>**\n').chapters[0]
        self.assertEqual("A <b>", h.title)
        self.assertIn("<h1>A &lt;b&gt;</h1>", h.html)
        self.assertNotIn("<script>", h.html)
        self.assertIn("&lt;script&gt;", h.html)
        self.assertIn("<strong>&lt;i&gt;</strong>", h.html)
        self.assertIn("&amp;", h.html)
        self.assertIn('<a href="a&quot;b">x</a>', doc('# A\n[x](a"b)\n').chapters[0].html)

    def test_links(self):
        h = doc("# A\n[web](https://example.org/a?b=1&c=2), [rel](../x.html) and [here](#top)\n").chapters[0].html
        self.assertIn('<a href="https://example.org/a?b=1&amp;c=2">web</a>', h)
        self.assertIn('<a href="../x.html">rel</a>', h)
        for bad in ("javascript:alert(1)", "data:text/html,x", "ftp://x/y", "//evil.example/x", "fig:2-1"):
            with self.assertRaisesRegex(BookError, r"books/t/en.md:5: link scheme not allowed"):
                doc(f"# A\n[x]({bad})\n")


class PagesTest(unittest.TestCase):
    def make(self, machine: bool = False) -> books.Book:
        meta = {"title": "First Aid", "subtitle": "TC 4-02.1 · US Army", "publisher": "Army", "year": 2018,
                "licence": "Public domain", "source": {"url": "https://example.org/fm.pdf", "sha256": "0" * 64}}
        book = books.Book("first-aid", Path("."), meta, "0" * 64, {})
        book.texts["en"] = FRONT + "Intro.\n\n# One\nA.\n\n# Two\nB.\n"
        book.texts["et"] = f'+++\nlang = "et"\nmachine = {str(machine).lower()}\n+++\nSissejuhatus.\n\n# Üks\nA.\n\n# Kaks\nB.\n'
        books.render_book(book, None)
        return book

    def test_contents_and_chapters(self):
        book = self.make()
        contents = books.contents_page(book, "en")
        self.assertIn('<html lang="en">', contents)
        self.assertIn('name="viewport"', contents)
        self.assertIn('href="../../book.css"', contents)
        self.assertIn("<p>Intro.</p>", contents)
        self.assertIn('<li><a href="2.html">Two</a></li>', contents)
        self.assertIn("<dt>Licence</dt><dd>Public domain</dd>", contents)
        self.assertIn('<a href="https://example.org/fm.pdf">', contents)
        self.assertNotIn('class="machine"', contents)
        first, last = books.chapter_page(book, "en", 1), books.chapter_page(book, "en", 2)
        self.assertIn('<a href="index.html">← First Aid</a>', first)
        self.assertIn('<a rel="next" href="2.html">Next →</a>', first)
        self.assertNotIn("Previous", first)
        self.assertIn('<a rel="prev" href="1.html">← Previous</a>', last)
        self.assertNotIn("Next", last)
        self.assertIn("<title>Two – First Aid</title>", last)

    def test_machine_translation_banner(self):
        book = self.make(machine=True)
        et = books.chapter_page(book, "et", 2)
        self.assertIn('<html lang="et">', et)
        self.assertIn('<p class="machine">Masintõlge inglise keelest · <a href="../../en/first-aid/2.html" hreflang="en">Näita originaali</a></p>', et)
        self.assertIn("Eelmine", et)
        self.assertIn('<a href="../../en/first-aid/index.html"', books.contents_page(book, "et"))
        self.assertIn("Sisukord", books.contents_page(book, "et"))
        self.assertIn("Allikas", books.contents_page(book, "et"))
        self.assertNotIn("machine", books.chapter_page(book, "en", 1))

    def test_shelf_groups_by_language(self):
        shelf = books.shelf_page([self.make()])
        self.assertLess(shelf.index('lang="en"'), shelf.index('lang="et"'))
        self.assertIn('<a href="en/first-aid/index.html"><strong>First Aid</strong><span>TC 4-02.1 · US Army</span></a>', shelf)
        self.assertIn('<a href="et/first-aid/index.html">', shelf)
        self.assertIn('href="book.css"', shelf)

    def test_shelf_order(self):
        first, other = self.make(), self.make()
        other.id = "a-book"
        self.assertLess(books.shelf_page([first, other]).index("en/a-book/"), books.shelf_page([first, other]).index("en/first-aid/"))
        first.meta["order"] = 1
        shelf = books.shelf_page([other, first])
        self.assertLess(shelf.index("en/first-aid/"), shelf.index("en/a-book/"))

    def test_site_layout_and_meta(self):
        book = self.make()
        with tempfile.TemporaryDirectory() as tmp:
            figure = Path(tmp) / "f.webp"
            figure.write_bytes(b"x")
            books.write_site([book], Path(tmp) / "site", REPO / "books" / "book.css", {"first-aid": {"2-1": figure}})
            names = sorted(str(p.relative_to(Path(tmp) / "site")) for p in (Path(tmp) / "site").rglob("*") if p.is_file())
        self.assertEqual(["book.css", "en/first-aid/1.html", "en/first-aid/2.html", "en/first-aid/index.html",
                          "et/first-aid/1.html", "et/first-aid/2.html", "et/first-aid/index.html",
                          "img/first-aid/2-1.webp", "index.html"], names)
        meta = books.meta_json([book], datetime.date(2026, 12, 8))
        self.assertEqual(("varu-books", "eng,est", "2026-12-08"), (meta["Name"], meta["Language"], meta["Date"]))

    def test_book_toml_checks(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp) / "first-aid"
            folder.mkdir()
            (folder / "en.md").write_text(FRONT + "# A\nx\n")
            good = 'title = "T"\nlicence = "PD"\n[source]\nurl = "https://example.org/x.pdf"\nsha256 = "' + "a" * 64 + '"\n'
            (folder / "book.toml").write_text(good)
            self.assertEqual("T", books.load_book(folder).title)
            for broken, message in ((good.replace('licence = "PD"\n', ""), r"book.toml:1: licence is missing"),
                                    (good.replace("a" * 64, ""), r"book.toml:5: source.sha256 is missing"),
                                    (good.replace("a" * 64, "abc"), r"book.toml:5: source.sha256 is not")):
                (folder / "book.toml").write_text(broken)
                with self.assertRaisesRegex(BookError, "books/first-aid/" + message):
                    books.load_book(folder)

    def test_figure_box_outside_page(self):
        if not all(shutil.which(t) for t in ("pdfinfo",)):
            self.skipTest("pdfinfo is not installed")
        with tempfile.TemporaryDirectory() as tmp:
            pdf = Path(tmp) / "t.pdf"
            pdf.write_bytes(tiny_pdf())
            book = books.Book("t", Path(tmp), {}, "0" * 64, {"a": books.Figure("a", 1, (0, 0, 300, 50), 7)})
            with self.assertRaisesRegex(BookError, r"books/t/figures.toml:7: figure 'a': box .* is outside page 1"):
                books.check_boxes(book, pdf, {"a"})


EN_BOOK = """+++
lang = "en"
+++

# 1. Bleeding

Apply 1,000 ml and 0.5 mg. See [chapter 2](2.html).

> **WARNING** Do not wait.

- first
    - nested

| Dose | Age |
|---|---|
| 5 ml | 10 |

![Figure 1. Tourniquet](fig:2-1)

# 2. Burns

Cool for 10 minutes.
"""

ET_BOOK = """+++
lang = "et"
machine = true
title = "Esmaabi"
subtitle = "Armee käsiraamat"
+++

# 1. Veritsus

Kasuta 1 000 ml ja 0,5 mg. Vaata [peatükki 2](2.html).

> **WARNING** Ära oota.

- esimene
    - sisemine

| Annus | Vanus |
|---|---|
| 5 ml | 10 |

![Joonis 1. Žgutt](fig:2-1)

# 2. Põletused

Jahuta 10 minutit.
"""


class TranslationTest(unittest.TestCase):
    def folder(self, tmp: str, et: str) -> Path:
        folder = Path(tmp) / "first-aid"
        folder.mkdir()
        (folder / "book.toml").write_text('title = "First Aid"\nlicence = "PD"\n[source]\nurl = "https://example.org/x.pdf"\n'
                                          'sha256 = "' + "a" * 64 + '"\n')
        (folder / "en.md").write_text(EN_BOOK)
        (folder / "et.md").write_text(et)
        return folder

    def load(self, et: str) -> books.Book:
        with tempfile.TemporaryDirectory() as tmp:
            return books.load_book(self.folder(tmp, et))

    def fails(self, et: str, pattern: str) -> None:
        with self.assertRaisesRegex(BookError, pattern):
            self.load(et)

    def rendered(self) -> books.Book:
        book = self.load(ET_BOOK)
        book.figures["2-1"] = books.Figure("2-1", 1, (0.0, 0.0, 1.0, 1.0), 1)
        books.render_book(book, {"2-1": (10, 10)})
        return book

    def test_matching_translation_loads(self):
        self.assertEqual({"en", "et"}, set(self.load(ET_BOOK).texts))

    def test_changed_number(self):
        self.fails(ET_BOOK.replace("0,5 mg", "0,6 mg"),
                   r"^books/first-aid/et\.md:10: numbers differ: English only 5; here only 6 \(English line 7\)$")

    def test_missing_block(self):
        self.fails(ET_BOOK.replace("> **WARNING** Ära oota.\n\n", ""), r"books/first-aid/et\.md:\d+: 7 blocks, English has 8")

    def test_changed_link_target(self):
        self.fails(ET_BOOK.replace("(2.html)", "(3.html)"),
                   r"et\.md:10: link targets differ: English \['2.html'\], here \['3.html'\]")

    def test_changed_callout_keyword(self):
        self.fails(ET_BOOK.replace("**WARNING**", "**HOIATUS**"),
                   r"et\.md:12: markup differs: English WARNING callout of 1 lines, here plain quote of 1 lines")

    def test_other_markup_differences(self):
        self.fails(ET_BOOK.replace("# 2. Põletused", "## 2. Põletused"), r"et\.md:23: markup differs: English heading # numbered 2\.")
        self.fails(ET_BOOK.replace("(fig:2-1)", "(fig:2-2)"), r"et\.md:21: .*link targets differ")
        self.fails(ET_BOOK.replace("    - sisemine", "- sisemine"), r"et\.md:14: markup differs: English list")

    def test_lists_up_to_ten_problems(self):
        head = '+++\nlang = "{}"\n+++\n\n'
        english = head.format("en") + "\n\n".join(f"Take {n} tablets." for n in range(1, 31)) + "\n"
        translated = head.format("et") + "\n\n".join(f"Võta {n + 100} tabletti." for n in range(1, 31)) + "\n"
        with self.assertRaises(BookError) as caught:
            books.check_translation(english, translated, "books/b/et.md", "books/b/en.md")
        lines = str(caught.exception).split("\n")
        self.assertEqual(11, len(lines))
        self.assertTrue(lines[0].startswith("books/b/et.md:5: numbers differ"))
        self.assertEqual("... and 20 more", lines[-1])

    def test_english_is_the_original(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = self.folder(tmp, ET_BOOK)
            (folder / "en.md").unlink()
            with self.assertRaisesRegex(BookError, "books/first-aid/en.md: missing"):
                books.load_book(folder)

    def test_decimal_comma_and_thousands(self):
        def check(en: str, tr: str) -> None:
            books.check_translation(FRONT + en, FRONT.replace("en", "et") + tr, "et.md", "en.md")

        check("0.5 g\n", "0,5 g\n")
        check("Use 1,000 ml\n", "Kasuta 1000 ml\n")
        check("Use 1,000 ml\n", "Kasuta 1 000 ml\n")
        check("Use 1,000 ml\n", "Kasuta 1 000 ml\n")
        check("Use 12,500 ml\n", "Kasuta 12 500 ml\n")
        with self.assertRaisesRegex(BookError, "numbers differ"):
            check("Use 1,000 ml\n", "Kasuta 100 ml\n")
        with self.assertRaisesRegex(BookError, "numbers differ"):
            check("0.5 g\n", "0,6 g\n")

    def test_callout_labels_in_the_readers_language(self):
        book = self.rendered()
        self.assertIn('<aside class="warning">\n<p><strong>HOIATUS</strong> Ära oota.</p>', book.documents["et"].chapters[0].html)
        self.assertIn("<strong>WARNING</strong> Do not wait.", book.documents["en"].chapters[0].html)
        for lang, label in (("lv", "BRĪDINĀJUMS"), ("lt", "ĮSPĖJIMAS"), ("fi", "VAROITUS")):
            d = render(f'+++\nlang = "{lang}"\n+++\n# A\n> **WARNING** x\n', "x.md", {}.get, str, books.STRINGS[lang]["callouts"])
            self.assertIn(f"<strong>{label}</strong> x", d.chapters[0].html)

    def test_front_matter_titles(self):
        book = self.rendered()
        contents, chapter = books.contents_page(book, "et"), books.chapter_page(book, "et", 2)
        self.assertIn("<h1>Esmaabi</h1>", contents)
        self.assertIn('<p class="subtitle">Armee käsiraamat</p>', contents)
        self.assertIn("<title>2. Põletused – Esmaabi</title>", chapter)
        self.assertIn("← Esmaabi", chapter)
        self.assertIn("<strong>Esmaabi</strong><span>Armee käsiraamat</span>", books.shelf_page([book]))
        self.assertIn("<h1>First Aid</h1>", books.contents_page(book, "en"))
        for bad in ("title = 5", 'subtitle = ""'):
            with self.assertRaisesRegex(BookError, r"en\.md:3: (title|subtitle) must be a non-empty string"):
                doc("# A\n", front=f'+++\nlang = "et"\n{bad}\n+++\n')

    def test_languages_in_shelf_order(self):
        book = self.rendered()
        for lang in ("fi", "lt", "lv"):
            book.documents[lang] = book.documents["et"]
        shelf = books.shelf_page([book])
        order = [shelf.index(f'<section lang="{lang}"') for lang in ("en", "et", "lv", "lt", "fi")]
        self.assertEqual(sorted(order), order)
        self.assertEqual("eng,est,lav,lit,fin", books.meta_json([book], datetime.date(2026, 12, 8))["Language"])


@unittest.skipUnless(shutil.which("pdftoppm") and shutil.which("cwebp"), "pdftoppm and cwebp are not installed")
class FigureRenderingTest(unittest.TestCase):
    def test_rectangle_figure(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            pdf = tmp / "t.pdf"
            pdf.write_bytes(tiny_pdf())
            book = books.Book("t", tmp, {}, "1" * 64, {"r": books.Figure("r", 1, (10.0, 10.0, 130.0, 70.0), 1)})
            files = books.figure_files(book, pdf, {"r"}, tmp / "cache")
            data = files["r"].read_bytes()
            self.assertEqual(b"RIFF", data[:4])
            self.assertEqual((251, 126), books.webp_size(data))  # 120 x 60 points at 150 dpi, edges rounded outwards
            again = books.figure_files(book, pdf, {"r"}, tmp / "cache")
            self.assertEqual(files, again)
            self.assertEqual(1, len(list((tmp / "cache" / "figures").glob("*.webp"))))

    def test_wide_figure_is_scaled_down(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            pdf = tmp / "t.pdf"
            pdf.write_bytes(tiny_pdf(600))
            book = books.Book("t", tmp, {}, "2" * 64, {"w": books.Figure("w", 1, (0.0, 0.0, 600.0, 100.0), 1)})
            width, height = books.webp_size(books.figure_files(book, pdf, {"w"}, tmp / "cache")["w"].read_bytes())
            self.assertEqual((1000, 168), (width, height))


@unittest.skipUnless(shutil.which("pdftoppm") and shutil.which("cwebp") and shutil.which("pdfinfo") and shutil.which("go"),
                     "go, pdfinfo, pdftoppm and cwebp are needed")
class BooksStepTest(unittest.TestCase):
    def test_step_writes_the_shelf_and_the_manifest_lists_it(self):
        pdf = tiny_pdf()
        sha = hashlib.sha256(pdf).hexdigest()
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            repo = tmp / "repo"
            (repo / "books" / "t").mkdir(parents=True)
            shutil.copyfile(REPO / "books" / "book.css", repo / "books" / "book.css")
            shutil.copyfile(REPO / "books" / "icon-48.png", repo / "books" / "icon-48.png")
            (repo / "zim").symlink_to(REPO / "zim")
            (repo / "books" / "t" / "book.toml").write_text(
                f'title = "Test"\nlicence = "Public domain"\n[source]\nurl = "https://example.invalid/t.pdf"\nsha256 = "{sha}"\n')
            (repo / "books" / "t" / "en.md").write_text(FRONT + "\n# One\nText.\n\n![Figure 1. A box](fig:r)\n")
            (repo / "books" / "t" / "figures.toml").write_text('[[figure]]\nid = "r"\npage = 1\nbox = [10.0, 10.0, 130.0, 70.0]\n')
            cache, out = tmp / "cache", tmp / "drive"
            seeded = cache / "books" / "pdf" / f"t_{sha[:12]}.pdf"  # the download is already there
            seeded.parent.mkdir(parents=True)
            seeded.write_bytes(pdf)

            region = parse_region({"id": "xx", "country_code": "XX", "library": [{"name": "varu-books", "source": "varu"}]})
            ctx = Context(repo=repo, out=out, cache=cache, region=region, sources={})
            (out / "library").mkdir(parents=True)
            (out / "library" / "varu-books_2020-01.zim").write_bytes(b"old")
            (out / "library" / "varu-books_2020-01.search").write_bytes(b"old")
            ctx.update_info(library={"varu-books_2020-01.zim": {"name": "varu-books", "title": "x", "language": "eng"}})
            with contextlib.redirect_stdout(io.StringIO()):
                step_books(ctx)
                step_manifest(ctx)

            files = sorted(p.name for p in (out / "library").iterdir())
            name = f"varu-books_{datetime.date.today():%Y-%m}"
            self.assertEqual([f"{name}.search", f"{name}.zim"], files)  # the older edition is gone
            listed = json.loads((out / "manifest.json").read_text())["library"]
            self.assertEqual([{"file": f"library/{name}.zim", "name": "varu-books", "title": "Varu handbooks",
                               "language": "eng", "size": (out / "library" / f"{name}.zim").stat().st_size}], listed)

    def test_step_does_nothing_without_a_varu_book(self):
        region = parse_region({"id": "xx", "country_code": "XX", "library": [{"name": "wikipedia_xx_all"}]})
        with tempfile.TemporaryDirectory() as tmp:
            ctx = Context(repo=REPO, out=Path(tmp, "drive"), cache=Path(tmp, "cache"), region=region, sources={})
            with contextlib.redirect_stdout(io.StringIO()):
                step_books(ctx)
            self.assertFalse(Path(tmp, "drive").exists())


class BookCheckTest(unittest.TestCase):
    def test_term_check_finds_the_missing_term(self):
        spec = importlib.util.spec_from_file_location("book_check", REPO / "tools" / "book-check.py")
        check = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(check)
        terms = {"casualty": {"en": r"\bcasualt(y|ies)\b", "et": ["kannatanu"]}}
        english = "+++\nlang = \"en\"\n+++\n\nMove the casualty.\n\nHelp the casualty.\n"
        estonian = "+++\nlang = \"et\"\n+++\n\nTõsta kannatanu ära.\n\nAita ohvrit.\n"
        checked, misses = check.term_misses(english, estonian, "et", terms)
        self.assertEqual(2, checked)
        self.assertEqual([(7, "casualty", "kannatanu")], misses)


if __name__ == "__main__":
    unittest.main()
