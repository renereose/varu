"""Varu books: the Markdown subset the books' text is written in.

Headings, paragraphs, lists, pipe tables, emphasis, links, callouts and figures.
Everything is escaped; raw HTML in the text is shown as text. Standard library only.
"""

from __future__ import annotations

import html
import re
import tomllib
from collections import Counter
from dataclasses import dataclass, field
from typing import Callable

FRONT_KEYS = {"lang", "machine", "title", "subtitle"}
CALLOUTS = ("WARNING", "CAUTION", "NOTE")
FIGURE_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]*$")

_FIGURE = re.compile(r"!\[(.*)\]\(fig:([^)\s]*)\)$")
_HEADING = re.compile(r"(#{1,6})\s+(.+?)\s*#*$")
_ITEM = re.compile(r"( *)([-*]|\d+\.)\s+(.*)")
_RULE = re.compile(r"\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?$")
_LINK = re.compile(r"\[([^\]]+)\]\(([^)\s]*)\)")
_SCHEME = re.compile(r"[A-Za-z][A-Za-z0-9+.-]*:")
_BOLD = re.compile(r"\*\*(.+?)\*\*")
_ITALIC = re.compile(r"\*(.+?)\*")
_CELL = re.compile(r"(?<!\\)\|")


class BookError(ValueError):
    """A problem in a book's files, worded as "books/<id>/<file>:<line>: <what>"."""


@dataclass
class Chapter:
    title: str
    html: str


@dataclass
class Document:
    lang: str
    machine: bool
    intro: str
    chapters: list[Chapter] = field(default_factory=list)
    title: str | None = None  # front matter title and subtitle override book.toml for this language
    subtitle: str | None = None


def split_front_matter(text: str, where: str) -> tuple[dict, str, int]:
    """The TOML between the "+++" lines, the rest, and the line the rest starts on."""
    lines = text.split("\n")
    if lines[0].strip() != "+++":
        raise BookError(f"{where}:1: the file must start with a +++ front matter block")
    for end, line in enumerate(lines[1:], start=1):
        if line.strip() == "+++":
            break
    else:
        raise BookError(f"{where}:1: the front matter is not closed with +++")
    block = "\n".join(lines[1:end])
    try:
        front = tomllib.loads(block)
    except tomllib.TOMLDecodeError as err:
        raise BookError(f"{where}:2: front matter: {err}") from err
    for key in front:
        if key not in FRONT_KEYS:
            row = next((n for n, line in enumerate(lines[1:end], start=2) if line.strip().startswith(key)), 2)
            raise BookError(f"{where}:{row}: unknown front matter key {key!r} (allowed: {', '.join(sorted(FRONT_KEYS))})")
    if not isinstance(front.get("lang"), str) or not front["lang"]:
        raise BookError(f"{where}:2: front matter needs lang")
    if not isinstance(front.get("machine", False), bool):
        raise BookError(f"{where}:2: machine must be true or false")
    for key in ("title", "subtitle"):
        if key in front and (not isinstance(front[key], str) or not front[key].strip()):
            row = next((n for n, line in enumerate(lines[1:end], start=2) if re.match(rf"\s*{key}\b", line)), 2)
            raise BookError(f"{where}:{row}: {key} must be a non-empty string")
    return front, "\n".join(lines[end + 1:]), end + 2


def plain(text: str) -> str:
    """The words of an inline text, without its markup."""
    return _ITALIC.sub(r"\1", _BOLD.sub(r"\1", _LINK.sub(r"\1", text))).strip()


def slug(text: str, taken: set[str]) -> str:
    base = re.sub(r"[^\w]+", "-", plain(text).lower()).strip("-_") or "section"
    name, n = base, 2
    while name in taken:
        name, n = f"{base}-{n}", n + 1
    taken.add(name)
    return name


class Renderer:
    """Turns one language file into a Document.

    figure(id) returns the (width, height) of a figure's image, or None when
    figures.toml does not have it; the page's own path to the image comes from
    image_path(id). labels maps a callout keyword (WARNING, CAUTION, NOTE) to the
    word shown for it; the Markdown always has the English keyword.
    """

    def __init__(self, where: str, figure: Callable[[str], tuple[int, int] | None],
                 image_path: Callable[[str], str], labels: dict[str, str] | None = None):
        self.labels = labels or {}
        self.where = where
        self.figure = figure
        self.image_path = image_path
        self.row = 1
        self.taken: set[str] = set()

    def fail(self, row: int, message: str):
        raise BookError(f"{self.where}:{row}: {message}")

    # -- inline ------------------------------------------------------------

    def emphasis(self, text: str) -> str:
        text = html.escape(text, quote=False)
        text = _BOLD.sub(r"<strong>\1</strong>", text)
        return _ITALIC.sub(r"<em>\1</em>", text)

    def inline(self, text: str, row: int) -> str:
        out, last = [], 0
        for m in _LINK.finditer(text):
            out.append(self.emphasis(text[last:m.start()]))
            url = m.group(2)
            if (_SCHEME.match(url) and not re.match(r"https?:", url, re.I)) or url.startswith("//") or not url:
                self.fail(row, f"link scheme not allowed in {m.group(0)!r}: use http, https or a relative path")
            out.append(f'<a href="{html.escape(url)}">{self.emphasis(m.group(1))}</a>')
            last = m.end()
        out.append(self.emphasis(text[last:]))
        return "".join(out)

    # -- blocks ------------------------------------------------------------

    def is_block_start(self, lines: list[str], i: int, top: bool) -> bool:
        line = lines[i]
        return bool(
            (top and _HEADING.match(line)) or line.startswith(">") or _ITEM.match(line) or _FIGURE.match(line.strip())
            or self.is_table(lines, i)
        )

    def is_table(self, lines: list[str], i: int) -> bool:
        return lines[i].lstrip().startswith("|") and i + 1 < len(lines) and bool(_RULE.match(lines[i + 1].strip()))

    def blocks(self, lines: list[str], first: int, top: bool, doc: Document | None = None) -> str:
        """HTML for lines (the first is on row `first`). At the top level a "#" heading
        closes the current chapter in doc and starts the next."""
        out: list[str] = []

        emit = out.append

        def flush() -> None:
            if doc is None:
                return
            if doc.chapters:
                doc.chapters[-1].html = "".join(out)
            else:
                doc.intro = "".join(out)
            out.clear()

        i = 0
        while i < len(lines):
            line, row = lines[i], first + i
            if not line.strip():
                i += 1
            elif top and (m := _HEADING.match(line)):
                level, text = len(m.group(1)), m.group(2)
                if level > 3:
                    self.fail(row, "headings go down to ### only")
                if level == 1:
                    flush()
                    self.taken = set()
                    doc.chapters.append(Chapter(plain(text), ""))
                    emit(f"<h1>{self.inline(text, row)}</h1>\n")
                else:
                    emit(f'<h{level} id="{slug(text, self.taken)}">{self.inline(text, row)}</h{level}>\n')
                i += 1
            elif m := _FIGURE.match(line.strip()):
                emit(self.render_figure(m.group(1), m.group(2), row))
                i += 1
            elif line.startswith(">"):
                j = i
                while j < len(lines) and lines[j].startswith(">"):
                    j += 1
                emit(self.quote([ln[1:].removeprefix(" ") for ln in lines[i:j]], row))
                i = j
            elif _ITEM.match(line):
                i = self.list(lines, i, first, out)
            elif self.is_table(lines, i):
                i = self.table(lines, i, first, out)
            else:
                j = i + 1
                while j < len(lines) and lines[j].strip() and not self.is_block_start(lines, j, top):
                    j += 1
                text = " ".join(ln.strip() for ln in lines[i:j])
                emit(f"<p>{self.inline(text, row)}</p>\n")
                i = j
        result = "".join(out)
        flush()
        return result

    def quote(self, lines: list[str], row: int) -> str:
        head = re.match(r"\*\*(WARNING|CAUTION|NOTE)\*\*", lines[0].strip())
        body = self.blocks(lines, row, top=False)
        if head:
            label = self.labels.get(head.group(1), head.group(1))
            lines = [lines[0].replace(f"**{head.group(1)}**", f"**{label}**", 1), *lines[1:]]
            body = self.blocks(lines, row, top=False)
            return f'<aside class="{head.group(1).lower()}">\n{body}</aside>\n'
        return f"<blockquote>\n{body}</blockquote>\n"

    def render_figure(self, caption: str, fid: str, row: int) -> str:
        if not FIGURE_ID.match(fid):
            self.fail(row, f"figure id {fid!r} may only have letters, digits, dot, dash and underscore")
        size = self.figure(fid)
        if size is None:
            self.fail(row, f"figure {fid!r} is not in figures.toml")
        alt = html.escape(plain(caption))
        text = f"<figcaption>{self.inline(caption, row)}</figcaption>" if caption.strip() else ""
        return (f'<figure><img src="{html.escape(self.image_path(fid))}" alt="{alt}" '
                f'width="{size[0]}" height="{size[1]}" loading="lazy">{text}</figure>\n')

    def list(self, lines: list[str], i: int, first: int, out: list[str]) -> int:
        """A list with one nested level (4 spaces). Returns the next line."""
        items: list[tuple[bool, str, str, int]] = []  # nested, tag, text, row
        while i < len(lines) and lines[i].strip():
            m = _ITEM.match(lines[i])
            if m:
                tag = "ol" if m.group(2)[0].isdigit() else "ul"
                items.append((len(m.group(1)) >= 4, tag, m.group(3), first + i))
            elif lines[i][0] == " " and items:
                nested, tag, text, row = items[-1]
                items[-1] = (nested, tag, f"{text} {lines[i].strip()}", row)
            else:
                break
            i += 1
        html_out: list[str] = []
        stack: list[str] = []  # open tags: the list, then the nested list

        def open_list(tag: str) -> None:
            html_out.append(f"<{tag}>\n")
            stack.append(tag)

        for nested, tag, text, row in items:
            if nested and len(stack) == 1:
                html_out.append("\n")
                open_list(tag)
            elif not nested and len(stack) == 2:
                html_out.append(f"</li>\n</{stack.pop()}>\n</li>\n")
            elif stack:
                html_out.append("</li>\n")
            if not stack:
                open_list(tag)
            html_out.append(f"<li>{self.inline(text, row)}")
        while stack:
            html_out.append(f"</li>\n</{stack.pop()}>\n")
        out.append("".join(html_out))
        return i

    def table(self, lines: list[str], i: int, first: int, out: list[str]) -> int:
        def cells(line: str) -> list[str]:
            return [c.strip().replace("\\|", "|") for c in _CELL.split(line.strip().strip("|"))]

        head, row = cells(lines[i]), first + i
        rows, j = [], i + 2
        while j < len(lines) and lines[j].lstrip().startswith("|"):
            rows.append((cells(lines[j]), first + j))
            j += 1
        header = "".join(f"<th>{self.inline(c, row)}</th>" for c in head)
        body = "".join("<tr>" + "".join(f"<td>{self.inline(c, r)}</td>" for c in cs) + "</tr>\n" for cs, r in rows)
        out.append(f'<div class="table"><table>\n<thead><tr>{header}</tr></thead>\n<tbody>\n{body}</tbody>\n</table></div>\n')
        return j


def render(text: str, where: str, figure: Callable[[str], tuple[int, int] | None],
           image_path: Callable[[str], str], labels: dict[str, str] | None = None) -> Document:
    """Render the text of a <lang>.md file. where names it in error messages."""
    front, body, first = split_front_matter(text, where)
    doc = Document(front["lang"], front.get("machine", False), "", title=front.get("title"), subtitle=front.get("subtitle"))
    renderer = Renderer(where, figure, image_path, labels)
    renderer.blocks(body.split("\n"), first, top=True, doc=doc)
    return doc


# ------------------------------------------------- translation check -------

_CALLOUT_HEAD = re.compile(r">\s*\*\*(" + "|".join(CALLOUTS) + r")\*\*")
_HEADING_SHAPE = re.compile(r"(#+) ?(\d+\.|[A-Z]\.)?")
_THOUSANDS_COMMA = re.compile(r"(?<=\d),(?=\d{3}\b)")
_THOUSANDS_SPACE = re.compile(r"(?<=\d)[ \u00a0\u202f](?=\d{3}\b)")
MAX_PROBLEMS = 10


def text_blocks(text: str, where: str) -> list[tuple[int, str]]:
    """The blocks after the front matter, split on blank lines, each with its first line number."""
    _, body, first = split_front_matter(text, where)
    found: list[tuple[int, list[str]]] = []
    for n, line in enumerate(body.split("\n"), start=first):
        if not line.strip():
            found.append((n, []))
        elif found and found[-1][1]:
            found[-1][1].append(line)
        else:
            found.append((n, [line]))
    return [(n, "\n".join(lines)) for n, lines in found if lines]


def block_shape(block: str) -> tuple:
    """What a translation keeps: the kind of block and its markup, never its words."""
    lines = block.split("\n")
    first = lines[0]
    if first.startswith("#"):
        m = _HEADING_SHAPE.match(first)
        return ("heading", m.group(1), m.group(2) or "")
    if first.startswith(">"):
        m = _CALLOUT_HEAD.match(first)
        return ("callout", m.group(1) if m else "plain quote", len(lines))
    if first.startswith("|"):
        return ("table", tuple(line.count("|") for line in lines), tuple(ln for ln in lines if re.fullmatch(r"[|\s:-]+", ln)))
    if first.startswith("!["):
        return ("figure", tuple(re.findall(r"\]\((fig:[^)]+)\)", block)))
    markers = [_ITEM.match(line) for line in lines]
    if markers[0]:
        return ("list", tuple((m.group(1), m.group(2)) for m in markers if m))
    return ("paragraph",)


def block_numbers(block: str, english: bool) -> list[str]:
    """The digit runs of a block, sorted; 1,000 and 1 000 count as 1000, 0,5 as 0.5."""
    if english:
        block = _THOUSANDS_COMMA.sub("", block)
    block = _THOUSANDS_SPACE.sub("", block)
    return sorted(re.findall(r"\d+", block))


def block_links(block: str) -> list[str]:
    return re.findall(r"\]\(([^)]+)\)", block)


def describe_shape(shape: tuple) -> str:
    if shape[0] == "heading":
        return f"heading {shape[1]}" + (f" numbered {shape[2]}" if shape[2] else "")
    if shape[0] == "callout":
        return f"{shape[1]} callout of {shape[2]} lines" if shape[1] in CALLOUTS else f"{shape[1]} of {shape[2]} lines"
    if shape[0] == "table":
        return f"table with {len(shape[1])} lines of {', '.join(map(str, shape[1]))} bars"
    if shape[0] == "figure":
        return "figure " + (", ".join(shape[1]) or "without id")
    if shape[0] == "list":
        return "list " + " ".join(f"{len(i)}:{m}" for i, m in shape[1])
    return shape[0]


def check_translation(english: str, translation: str, where: str, english_where: str) -> None:
    """Raise a BookError listing up to ten ways the translation differs from the English file."""
    en, tr = text_blocks(english, english_where), text_blocks(translation, where)
    problems: list[str] = []
    if len(en) != len(tr):
        row = tr[min(len(en), len(tr))][0] if len(tr) > len(en) else (tr[-1][0] if tr else 1)
        problems.append(f"{where}:{row}: {len(tr)} blocks, English has {len(en)}; blocks are separated by blank lines and "
                        "must match the English one for one")
    for (en_row, a), (row, b) in zip(en, tr):
        why = []
        if (shape_a := block_shape(a)) != (shape_b := block_shape(b)):
            why.append(f"markup differs: English {describe_shape(shape_a)}, here {describe_shape(shape_b)}")
        if block_links(a) != block_links(b):
            why.append(f"link targets differ: English {block_links(a)}, here {block_links(b)}")
        if (na := block_numbers(a, True)) != (nb := block_numbers(b, False)):
            only_en, only_tr = Counter(na) - Counter(nb), Counter(nb) - Counter(na)
            why.append("numbers differ: English only " + (" ".join(sorted(only_en.elements())) or "none")
                       + "; here only " + (" ".join(sorted(only_tr.elements())) or "none"))
        if why:
            problems.append(f"{where}:{row}: " + "; ".join(why) + f" (English line {en_row})")
    if problems:
        extra = len(problems) - MAX_PROBLEMS
        raise BookError("\n".join(problems[:MAX_PROBLEMS]) + (f"\n... and {extra} more" if extra > 0 else ""))
