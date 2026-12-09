# Plan: Varu books, one compact and translatable format for the library's books

Status: approved 2026-12-08 with the recommended option for every decision. Requested by the user: "books and stuff
like that in one format … wiki can stay but books should be converted to a very compact
format that can be translated and compressed for browser install/phone usage".

Hard rules: no third-party apps or online services at runtime; the builder stays Python
standard library, `zim/` and the launcher keep their current Go dependencies; tools run
only at release time may be required on PATH, as `pmtiles` already is; releases are built
locally with `release.sh`.

## 1. The problem, measured

Wikipedia and WikiMed are HTML in ZIM files: they read and search well and **stay as they
are**. The other books come from Kiwix's *zimgit* collections: a ZIM holding one index
page, 5.6 MB of PDF viewer scripts and a pile of PDFs. Varu ships
`zimgit-post-disaster_en_2024-05` to reach the 24 documents `viewer/topics.json` links.

Surveyed 2026-12-08 (every PDF opened, text extracted, images sampled and re-encoded):

| | Post Disaster Resource Library | the 24 linked documents |
|---|---|---|
| Download today | 645 MB | (inside the 645 MB) |
| PDFs, pages | 108, 12,568 | 24, 4,630 |
| Text | 19.7 MB, **4.8 MB** compressed | 6.4 MB, ~1.5 MB compressed |
| Images as embedded | 516 MB (22,083) | 129 MB (11,912) |
| Images re-encoded, best of WebP or original | ~215 MB | ~55 MB |
| Scanned (no text layer) | 7 PDFs, 8% of pages | 1 (SAS Survival Handbook) |

- **Text is almost free; pictures are the whole cost.** All 108 documents' text fits in
  under 5 MB compressed.
- A PDF is a printed page: tiny on a phone, English only, not translatable, and its text
  is not searched (`zim.BuildIndex` reads `text/html` entries only).
- The web app keeps every book in the browser's storage: 645 MB of PDFs decides whether
  an install fits on an iPhone.
- Kiwix's `zimgit-water_en` and `zimgit-medicine_en` are exact subsets of the
  post-disaster library (same files, same hashes): adding them would add nothing.

Survey files: per-PDF CSVs (pages, bytes, text, images, scanned, language, first words)
and trial conversions, kept outside the repository; rerun the survey on a new edition.

## 2. The idea

A **Varu book** is a ZIM file Varu builds itself: each source document turned into clean
HTML chapters with figures as small WebP or PNG images, text in zstd clusters, every
language in the same file. Text is written once, tidied by a person, translated once and
reviewed like any other text in the repository.

```
source PDF (pinned URL + sha256)
  → import, once per document:  draft Markdown + figure list     (tools/book-import.py)
  → tidy by hand, commit:       books/<id>/en.md, figures.toml   (reviewable, diffable)
  → translate, once:            books/<id>/et.md, lv.md, …       (machine, then native review)
  → release, every time:        Markdown → HTML, figures cut from the PDF → one ZIM → search index
```

Why ZIM and not a new format: the reader, search, title search, the installer's
downloads and edition cleanup, the web app's storage and range reads, `topics.json` links
and the library page already handle ZIM on every device (Go, WebAssembly, Android). A new
format needs a second reader in all three; EPUB is a deflate zip and a new reader too.

## 3. Decisions (recommended option first)

1. **Container.** **A:** ZIM written by Varu. B: a folder of HTML files per book
   (thousands of small files, slow on exFAT sticks and in browser storage, no
   compression). C: EPUB.
2. **ZIM writer.** **A:** `zim/write.go` in Go with zstd from `klauspost/compress`
   (already a dependency), round-trip tests through the existing reader;
   `zim/cmd/varu-zim` turns a folder into a ZIM and the builder runs it with `go run`,
   like `varu-index`. About 350 lines + tests. B: `python-libzim` (the builder's first
   pip dependency). C: Kiwix's `zimwriterfs` (a C++ tool on the release Mac).
3. **When conversion happens.** **A:** once per document, by an import tool; a person
   tidies the draft and commits it; the release only renders it. The trial conversions
   show why: running headers, page numbers and footnotes land in the text, hyphenated
   lines stay split, bold lines pass for headings. B: convert at every release (no
   review, corrections are lost).
4. **Text format in the repository.** **A:** a small Markdown subset (headings,
   paragraphs, lists, tables, emphasis, links, figures) rendered by ~150 lines of
   standard-library Python with tests. Front matter: source, licence, language,
   `machine: true` until a native speaker has read it. B: JSON blocks (stdlib parser,
   unpleasant to edit).
5. **Figures.** **A:** one image per figure, rendered from a crop of the page with
   `pdftoppm` at release time (the import writes `figures.toml`: page, crop box, caption).
   PDFs store diagrams as hundreds of fragments (989 in 120 pages of the SODIS manual), so
   extracting embedded images is useless. Encode each figure as lossy WebP (photos, max
   1000 px) or lossless WebP/PNG (line drawings), whichever is smaller; the survey found
   lossy WebP makes small 1-bit drawings 3 to 5 times larger. Cached between releases;
   the repository holds text only. B: commit the images (simpler release, git grows by
   tens of MB).
6. **PDF reading in the import tool.** **A:** PyMuPDF in a venv, for the import tool only
   (`tools/`, run by a person, never by the release): the survey's trial converter got
   headings from font sizes and real tables with it. AGPL is no concern for a tool run
   locally whose output is our own text. B: poppler's `pdftohtml -xml` (no pip, untried).
7. **Translation engine** (on the release Mac at import time, never on a device).
   **A or B by a blind test:** Mozilla's Firefox Translations models (en→et 77 MB, en→fi
   79 MB, en→lv 93 MB, en→lt 93 MB, en→ru 206 MB) or the University of Helsinki's OPUS-MT
   models, each run by a local command-line tool. 50 paragraphs per language; a native
   speaker picks. C: translate on the device (80–200 MB per language on every phone, slow
   on a Pi; only worth it later, for Wikipedia pages).
8. **Packaging.** **A:** one ZIM for the whole shelf and every language,
   `varu-books_<YYYY-MM>.zim` (fits `_DATED`, so older editions are removed as today),
   paths `en/<book>/<chapter>`, `et/<book>/<chapter>`, figures stored once and shared. A
   language adds only its text (~0.5 MB compressed for the first shelf), so per-language
   files save little and would copy every figure. "Show original" is the sibling path.
   B: one ZIM per language. C: one per document.
9. **Hosting.** **A:** GitHub release assets, as the search indexes already are, and the
   R2 bucket for the web app. Kiwix is no longer involved for these books. The original
   post-disaster library stays available as an optional download for people who want
   the PDFs.
10. **Which documents.** **A:** a shelf chosen by licence first (section 5), then by use:
    whole documents when short, chosen chapters when long (FM 21-76 and FM 3-05.70 are
    two editions of the same manual, both replaced by ATP 3-50.21 *Survival*, 2018: use
    that; the Kiwix copy of 3-05.70 is also marked for US government distribution only). B: convert whole collections (108
    documents, 12,568 pages, most never opened).

## 4. In the reader

- Book pages use Varu's own stylesheet (one CSS file in the ZIM): readable at phone
  width, light and dark, printable.
- Each chapter ends with previous, contents and next. A book's first page names the
  original: title, publisher, year, licence, link.
- A translated page starts with one line, "Machine translated from English · Show
  original", until a native speaker has reviewed it.
- Search inside the text works as for Wikipedia (`varu-index`, unchanged); results show
  their language.
- `topics.json` links chapters in `varu-books`, in the reader's language when there is
  one, else English.
- The wizard offers "Handbooks" with its real size in place of the post-disaster
  library.

## 5. Licences and safety

A translation or adaptation is a derivative work, and the survey found 24 of the 108
PDFs marked as copyrighted. Of the 24 linked documents:

| | Documents |
|---|---|
| Free to convert and translate | US federal works: ATP 3-50.21 (in place of FM 3-05.70 and FM 21-76), FM 4-25.11, Winter Survival Course (USMC), Ready.gov supply list, FEMA H-20, FEMA safe room, USDA canning guide 6; Verrill's *Knots, Splices and Rope Work* (1917); SODIS's Safe Water School manual (adaptation allowed with credit); the Washington State water leaflet (to confirm) |
| Ask first | Hesperian (*Where There Is No Doctor*, *Where There Is No Dentist*), Kearny's *Nuclear War Survival Skills* (two links), Agromisa (Agrodok 12), Ontario Nature foraging guide, UT Extension canning, the debris hut and knots-and-splices handbooks |
| Not ours to convert | SAS Survival Handbook (a commercial book, scanned), *Bush Leatherwork*, *Foxfire One* (all rights reserved) |

The 11 free documents: 1,809 pages, 2.5 MB of text, 38 MB of embedded images; as a Varu
book roughly **15–20 MB in English plus about 0.5 MB per language**, against 645 MB
today. Checkpoint A replaces this estimate with a measured one.

- `book.toml` names each document's licence and source; the release refuses a book
  without one.
- **Numbers must survive translation.** The release compares the numbers in each source
  paragraph with its translation (doses, temperatures, times, ratios) and refuses a
  mismatch; units likewise.
- Words inside a figure are not translated: the import flags figures with text so the
  caption can carry it.
- Official Estonian, Latvian, Lithuanian and Finnish guidance (`[[documents]]` today) can
  take the same road once reuse is confirmed, already in the reader's language.

## 6. Steps and checkpoints

1. **Writer.** `zim/write.go` + `varu-zim`; tests write and read back paths, titles,
   MIME types, metadata, redirects and the main page.
2. **One book in English.** Import TC 4-02.1, tidy it, render, write, index.
   **Checkpoint A:** it reads well at phone width in the web app and on Android, search
   finds its text, and the tidy-up time per page and the figure sizes are written down:
   they set the cost and size of every later book. (FM 4-25.11 was planned, but it is
   the 2002 manual that TC 4-02.1 replaced: it says to use a tourniquet only "as a LAST
   RESORT", where TC 4-02.1 says to apply one immediately for life-threatening
   bleeding. The newest, ATP 4-02.11 of March 2026, supersedes TC 4-02.1; it is on
   armypubs.army.mil and replaces TC 4-02.1 in a later release, chosen chapters.)
3. **Translation.** The engine test, that book in Estonian, the machine-translated line,
   "Show original", the number check. **Checkpoint B:** a native speaker reads it.
4. **The first shelf.** The other free documents (chosen chapters of the long ones),
   release assets, region files take `varu-books` in place of `zimgit-post-disaster_en`,
   `topics.json` links chapters, the web app published. **Checkpoint C:** sizes against
   section 5's estimate.
5. **Later.** Permission requests (Hesperian first); Latvian, Lithuanian, Finnish and
   Russian; OCR (`tesseract`) for scanned documents worth keeping; official guidance
   through the same road.

Not in this plan: changing how Wikipedia or WikiMed are stored or shown, and on-device
translation.

## 7. Formats

```
books/
  book.css           the stylesheet, copied into the ZIM
  icon-48.png        the ZIM's illustration (48×48)
  <id>/              one document; the folder name is its id
    book.toml        source, licence, metadata
    en.md            the text; et.md, lv.md, … later
    figures.toml     the figures, cut from the source at release
```

`book.toml`:

```toml
title = "First Aid"
subtitle = "TC 4-02.1 · US Army · 2016, with changes to 2018"
publisher = "Headquarters, Department of the Army"
year = 2018
order = 1          # optional: books with an order come first on the shelf, the rest by folder name
licence = "US federal government work, public domain. Approved for public release; distribution is unlimited."

[source]
url = "https://…"
sha256 = "…"
```

`<lang>.md`, a Markdown subset with TOML front matter:

```
+++
lang = "en"
machine = false       # true: a machine translation not yet reviewed
title = "Esmaabi"     # optional: replaces book.toml's title and subtitle in this language
subtitle = "…"        # optional
+++

Text before the first "#" is the introduction, shown on the contents page.

# Evaluating a casualty                 each "#" starts a chapter page
Paragraph. **bold**, *italic*, [a link](https://…).

## 1-1. Section                          "##" and "###" inside a chapter
- bullet
    - nested bullet (4 spaces)
1. numbered

> **WARNING** Do not move the casualty …     a callout: WARNING, CAUTION or NOTE
                                             (English in every language file; the page shows the reader's word)

![Figure 2-1. Opening the airway](fig:2-1)   a figure from figures.toml, on its own line

| Header | Header |
|---|---|
| cell | cell |
```

`figures.toml` (the caption lives in the Markdown):

```toml
[[figure]]
id = "2-1"
page = 34                           # 1-based page of the source PDF
box = [72.0, 100.5, 540.0, 380.0]   # x0, y0, x1, y1 in PDF points, origin top left
```

A translation (`et.md`, `lv.md`, `lt.md`, `fi.md`) follows the English file block by
block, and the build fails with `books/<id>/<lang>.md:<line>: …` (up to ten problems
listed) when it does not. Blocks are separated by blank lines. Each block keeps its
markup: the heading level and number, list markers and indents, table shape and
separator row, the callout keyword, figure ids and link targets; and its numbers:
`0,5` is `0.5`, and `1,000`, `1000` and `1 000` (also with a no-break or narrow
no-break space) are the same. The English file is never checked against itself. As the
blocks match, chapter n is the same chapter in every language, which "Show original"
relies on. The shelf, the contents and the `Language` metadata list languages as en, et,
lv, lt, fi.

Inside the ZIM (`library/varu-books_<YYYY-MM>.zim`, its index beside it as `.search`):

```
index.html                 the shelf, every book in every language (main page)
book.css
<lang>/<id>/index.html     contents, introduction, source and licence
<lang>/<id>/<n>.html       chapter n, from 1
img/<id>/<figure id>.webp
```

Metadata: Name `varu-books`, Title `Varu handbooks`, Language `eng` (a comma list as
languages are added), Creator and Publisher `Varu`, Date, Description,
`Illustration_48x48@1`.

Tools:

- `go run ./cmd/varu-zim -in DIR -out FILE.zim -main index.html -meta meta.json
  -illustration icon-48.png` (in `zim/`): every file under DIR becomes an entry at its
  slash path; MIME from the extension; an HTML page's title from its `<title>`; HTML
  pages are the front articles. Writes through `FILE.zim.part`.
- `python3 -m builder.books --out DRIVE [--cache DIR] [--only ID]`: writes
  `DRIVE/library/varu-books_<YYYY-MM>.zim` and its `.search`. Needs Go, `pdftoppm`
  (poppler) and `cwebp`.
- Figures: the crop rendered at 150 dpi, scaled to at most 1000 px wide, encoded as
  lossless WebP and as lossy WebP (quality 60), the smaller kept; cached by source hash,
  page and box.
- `tools/book-import.py SOURCE.pdf --id ID [--pages A-B]` (PyMuPDF, in a venv): writes
  draft `books/<id>/en.md` and `figures.toml` for a person to tidy.

### In the release (step 4)

A region file lists the shelf like any book, marked as built by Varu:

```toml
[[library]]
name = "varu-books"
source = "varu"    # built from books/ by the builder, hosted with the release
```

- `python3 -m builder` has a `books` step: when the region lists a `source = "varu"`
  book it builds the shelf into `DRIVE/library/` (as `builder.books` does) and records
  it, so `manifest.json`'s `library` lists it like the other books. The `library` step
  skips `source = "varu"` entries, so `--skip library` still builds the shelf.
- `builder.release` takes `library/varu-books_*.zim` and its `.search` from `--drive`,
  copies both into `--out` (so `release.sh` uploads them as release assets) and into
  `<cache>/zim/` (where `TestTopics` looks), and writes the region's `regions.json`
  entry:
  `{"name": "varu-books", "title": "Varu handbooks", "language": "eng", "file":
  "varu-books_2026-12.zim", "url": "release:varu-books_2026-12.zim", "size": …,
  "sha256": …, "default": true, "search": {"asset": …, "size": …, "sha256": …,
  "path": "library/varu-books_2026-12.search"}}`.
- The installer resolves a book's `release:` URL against the release, as it does for
  assets, and the wizard ticks `default` books (they are small), also when updating a
  drive that does not have them yet.
- `web/build.sh` adds the drive's books (each `manifest.json` `library` file and its
  `.search`) to the files it publishes; the web app's install page offers
  "Handbooks", ticked, with its size. Wikipedia and the other large books stay in the
  apps and on sticks.

## 8. Results

**Checkpoint A, 2026-12-08** (launcher on macOS, a 390 px wide browser, light and dark):

| | TC 4-02.1 |
|---|---|
| Source | 120-page PDF, 1.6 MB, pinned by sha256 |
| Import | 7.5 s; 32 chapters, 954 list items, 205 callouts, 3 figures, no running headers left |
| Tidy-up | about 85 to 150 fixes per third, checked against the PDF; estimated 6–10 minutes per 10 pages for a person (1–2 hours for this book) |
| Varu book | **110 KB** ZIM + 51 KB search index |
| Search | "tourniquet immediately" finds chapter 6 first |

- Chapter headings drop the Army task codes ("6. Perform First Aid for Bleeding of an
  Extremity"); "See Chapter 6, Task 081-COM-1032, on page 6-1" became a link to the
  chapter. References to other Army publications stay as printed.
- Not yet checked in the web app or on Android: neither can receive the book until step
  4 adds it to the release. Both run the same launcher code that served these pages.
- Limits of the Markdown subset met so far: a list that continues after a callout
  starts a new list (its nesting is lost); a fourth heading level becomes `###` or a
  bold line.
- Step 3 (the builder, before the translations arrive): wording for lv, lt and fi next
  to en and et; callout labels in the reader's language (HOIATUS, BRĪDINĀJUMS, ĮSPĖJIMAS,
  VAROITUS, …) while the Markdown keeps WARNING, CAUTION and NOTE; `title` and `subtitle`
  in a language file's front matter override `book.toml` on that language's contents
  page, chapter titles and shelf entry; and the block-by-block translation check above.
- Step 3, 2026-12-08: TC 4-02.1 in et, lv, lt and fi, `machine = true`, each passing the
  block and number check. The shelf with five languages is 356 KB + 394 KB search index.
  Chapters 21 and 22 print no paragraph numbers in the PDF and chapter 26 prints 26-8
  twice; all three now count up in every language. The engines of decision 7, on an M1
  Pro (`tools/book-translate.py`, models under `~/.cache/varu/translate/`):

  | | Firefox Translations | OPUS-MT (tc-big, CTranslate2 int8) |
  |---|---|---|
  | Model per language | 34 MB | about 230 MB |
  | Whole book, et | 11 s, number check passes | 85 s, 4 blocks fail (911 → 9111, ½ → digits) |
  | Sample, 49 blocks × 4 languages | number check passes | one fi block loses a number |

  Both get first aid terms wrong in places ("dressing" as a sauce, "ohver" for casualty).
  The blind comparison by native speakers (checkpoint B) decides which text ships.
  `tools/book-check.py` (run after every `book-translate.py`) adds a spell check per
  language (Vabamorf for et, Hunspell dictionaries for lv and lt, Voikko for fi) and the
  fixed terms of `books/terms.toml` (30 terms, each from the national Red Cross guide or
  term bank). Whole book, terms missing of 1155 checks:

  | | et | lv | lt | fi |
  |---|---|---|---|---|
  | Current text | 27 | 31 | 27 | 34 |
  | Firefox Translations | 412 | 488 | 337 | 424 |
  | OPUS-MT | 241 | 469 | 230 | 432 |

  Most engine misses are "casualty" as victim (et "ohver", fi "uhri", lt "auka") and
  "litter" as a litter of young (et "pesakond", fi "pentue"). The spell check finds
  invented words but not wrong meanings, and the lv and lt dictionaries lack many
  correct first aid words (lt "neštuvai"), so its rate only compares engines within
  et and fi.
- Step 4, 2026-12-09: four more books, chosen chapters, each in et, lv, lt and fi
  (`machine = true`, all passing the block, number, spelling and term checks):

  | Book | Source | Kept | English words |
  |---|---|---|---|
  | Survival (`atp-3-50-21`) | ATP 3-50.21, 2018 | water, food (to 4-44), fire, shelter and clothing, knots | 27,000 |
  | Winter Survival (`usmc-winter-survival`) | MWTC handbook, 2002 | survival needs, kit, water, shelters and fires, signalling, snowshoes, cold injuries, avalanche and ice | 18,700 |
  | Are You Ready? (`fema-are-you-ready`) | FEMA IS-22, 2004 | planning, kit, shelter, floods, storms, cold, heat, fires, hazmat, nuclear plants, CBRN, recovery | 21,500 |
  | Safe Water (`sodis-safe-water`) | Safe Water School manual, 2014 | water and health, treatment, SODIS, chlorination, storage, hygiene, sanitation | 6,500 |

  Left out on purpose: ATP 3-50.21's survival medicine chapter and the winter book's
  medical aid and casualty evacuation sections (kerosene and tobacco against worms, DDT,
  maggot therapy, home suturing, loosening tourniquets; first aid is TC 4-02.1's), the
  winter book's navigation chapter (set at 38° N), and the EPA bleach leaflet (its drop
  table assumes US 8.25 % bleach; Baltic and Finnish bleach is about 4–5 %). FEMA's and
  the Army's bleach doses assume 5.25–6 % and say to dose again or wait longer. The
  shelf with five books in five languages: **3.9 MB** ZIM + 1.4 MB search index. The
  importer needed heavy tidying on all four (boxed text, outline levels, captions,
  Wingdings bullets); the EPA leaflet's text boxes gave no text at all.
- The launcher lets browsers keep book pages for an hour; two releases in the same
  month share a file name, so a page can be an hour stale after an update.
- Kiwix apps would open these files but show no title suggestions: those need a Xapian
  title index, which Varu does not write (Varu's own title search works).
