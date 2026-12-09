#!/usr/bin/env python3
"""Turn a source PDF into a draft Varu book: en.md, figures.toml and a stub book.toml.

A one-off authoring tool. A person tidies the draft by hand and commits it; the release
only renders the committed text (docs/plans/varu-books.md, decisions 3, 5, 6 and section 7).
It is not imported by the builder and never runs in a release.

Set up (PyMuPDF is AGPL and is used here only, on the machine of whoever runs it):

    python3 -m venv ~/.cache/varu-book-venv
    ~/.cache/varu-book-venv/bin/pip install pymupdf
    ~/.cache/varu-book-venv/bin/python -I tools/book-import.py SOURCE.pdf --id ID \
        [--pages A-B] [--out DIR] [--preview DIR] [--force]
    ~/.cache/varu-book-venv/bin/python -I tools/book-import.py --self-test

What the draft gets right: reading order (two columns), running headers and page numbers
removed, hyphenated lines rejoined, headings from the contents (or the largest recurring
heading font) and from numbering such as "2-14.", bullet and lettered lists, WARNING /
CAUTION / NOTE callouts, ruled tables, and one figure per caption (the crop is a box in PDF
points, never one entry per image fragment). What stays for a person: list nesting that the
indent did not show, table headers, figure crops (check them with --preview), compound
words split across lines, and anything the source set in an unusual way.
"""

import argparse
import collections
import hashlib
import re
import sys
import time
from pathlib import Path

BAND = 0.11                 # top and bottom share of a page that can hold running text
HEAD_RATIO = 1.15           # a heading is at least this much larger than body text
CLUSTER_GAP = 12.0          # graphics closer than this belong to one figure
MIN_FIG = 60.0              # smallest side of an uncaptioned figure
INDENT_STEP = 9.0           # marker indent that makes a list item nested
KEYWORDS = ("WARNING", "CAUTION", "NOTE", "DANGER")

# Symbol-font bullets that PDFs map to the private use area.
PRIVATE_BULLETS = {"": "•", "": "■", "": "•", "": "▪",
                   "": "•", "": "•", "": "•"}
LIGATURES = {"ﬀ": "ff", "ﬁ": "fi", "ﬂ": "fl", "ﬃ": "ffi",
             "ﬄ": "ffl", "ﬅ": "st", "ﬆ": "st"}

BULLET_RE = re.compile(r"^([•■▪◦●○□–—\-*·])\s+(?=\S)")
LETTER_RE = re.compile(r"^([a-z]\.)\s+(?=\S)")
PAREN_RE = re.compile(r"^(\((?:[a-zA-Z]|\d{1,2})\))\s*(?=\S)")
NUM_RE = re.compile(r"^(\d{1,2}[.)])\s+(?=\S)")
PARA_NUM_RE = re.compile(r"^(\d{1,2}-\d{1,3}\.)\s*(.*)$")
CHAPTER_LABEL_RE = re.compile(r"^(chapter|appendix|part|annex)\s+[0-9a-z]{1,4}$", re.I)
CAPTION_RE = re.compile(r"^(?:figure|fig\.?)\s+((?:[A-Za-z]{1,2}-)?\d+(?:[-.]\d+)*[A-Za-z]?)\s*[.:\u2014\u2013]\s*(.*)$", re.I)
DATE_RE = re.compile(r"^\d{1,2}\s+[A-Z][a-z]+\s+\d{4}$")
PAGENO_RE = re.compile(r"^(?:[A-Z]{1,3}[- ])?(?:\d{1,3}-)?\d{1,4}$|^[ivxlcdm]{1,6}$|^page\s+\d+(\s+of\s+\d+)?$", re.I)
KEYWORD_ALONE_RE = re.compile(r"^(WARNING|CAUTION|NOTE|DANGER)S?\s*[:.]?$")
KEYWORD_LEAD_RE = re.compile(r"^(?:(WARNING|CAUTION|NOTE|DANGER)S?\s*[:.]\s*|(Warning|Caution|Note)\s*[:.]\s+)(\S.*)$")
FRONT_RE = re.compile(r"remove old pages|insert new pages|by order of the secretary|"
                      r"distribution restriction|summary of change|^change\s*\d|this publication is available at", re.I | re.M)
LEADER_RE = re.compile(r"(\.{3,}|\s)\s*[\dA-Za-z]{1,3}(?:-\d{1,3})?\s*$")


# ---------------------------------------------------------------- pure helpers

def clean_text(s):
    """Normalise one extracted string: bullets, ligatures, odd spaces."""
    out = []
    for ch in s:
        if ch in PRIVATE_BULLETS:
            out.append(PRIVATE_BULLETS[ch])
        elif ch in LIGATURES:
            out.append(LIGATURES[ch])
        elif "" <= ch <= "":
            out.append(" ")
        elif ch in "      ":
            out.append(" ")
        elif ch in "­​﻿":
            continue
        else:
            out.append(ch)
    return "".join(out)


def norm_key(s):
    """Digits folded to '#', so "2-19" and "3-4" count as the same running line."""
    return re.sub(r"\s+", " ", re.sub(r"\d+", "#", s.strip().lower()))


def label_key(s):
    """Like norm_key, but "Chapter 1" keeps its number: one label per chapter is a title, not a running head."""
    return s.strip().lower() if CHAPTER_LABEL_RE.match(s.strip()) else norm_key(s)


def join_decision(prev, nxt, compounds=frozenset()):
    """How two wrapped lines meet: 'space', 'drop' (hyphen removed) or 'keep' (real hyphen)."""
    if not (prev.endswith("-") and not prev.endswith("--")):
        return "space"
    m = re.match(r"[a-z][a-z-]*", nxt)
    if not m or not prev[:-1] or not prev[-2].isalpha():
        return "space" if not m else "keep"
    left = re.search(r"[A-Za-z]+(?:-[A-Za-z]+)*(?=-$)", prev)
    first = re.match(r"[a-z]+", nxt).group(0)
    if left and (left.group(0) + "-" + first).lower() in compounds:
        return "keep"
    return "drop"


def join_lines(lines, compounds=frozenset()):
    """Plain-text version of the paragraph join: rejoin word- + lowercase, else a space."""
    out = ""
    for ln in lines:
        ln = ln.strip()
        if not ln:
            continue
        if not out:
            out = ln
            continue
        how = join_decision(out, ln, compounds)
        out = out[:-1] + ln if how == "drop" else (out + ln if how == "keep" else out + " " + ln)
    return out


def parse_marker(text):
    """List marker at the start of a line: (kind, label, rest) or None.

    kind is 'bullet' (label dropped), or 'letter', 'paren', 'num' (label kept in the text).
    """
    t = text.strip()
    m = BULLET_RE.match(t)
    if m:
        return "bullet", m.group(1), t[m.end():]
    if PARA_NUM_RE.match(t):
        return None
    for kind, rx in (("paren", PAREN_RE), ("letter", LETTER_RE), ("num", NUM_RE)):
        m = rx.match(t)
        if m:
            return kind, m.group(1), t[m.end():]
    return None


def numbered_heading(text, bold=False, larger=False):
    """True when a line like "2-8. Mouth-to-Nose Method" is a section title, not a paragraph."""
    m = PARA_NUM_RE.match(text.strip())
    if not m:
        return False
    rest = m.group(2).strip()
    if not rest or len(rest) > 90 or rest[-1] in ".,;:—" or (rest[-1] == "-" and not bold):
        return False
    if bold or larger:
        return True
    words = re.findall(r"[A-Za-z][A-Za-z'’-]*", rest)
    if not words or len(words) > 9:
        return False
    small = {"a", "an", "the", "of", "and", "or", "for", "to", "in", "on", "at", "by", "with", "as", "from"}
    cap = [w for w in words if w[0].isupper() or w.lower() in small]
    return len(cap) == len(words)


def callout_leader(text):
    """(keyword, rest) when a line opens a callout, else None. rest may be empty."""
    t = text.strip()
    m = KEYWORD_ALONE_RE.match(t)
    if m:
        return m.group(1), ""
    m = KEYWORD_LEAD_RE.match(t)
    if m:
        return (m.group(1) or m.group(2)).upper(), m.group(3)
    return None


def parse_caption(text):
    """(figure id, caption text) for "Figure 2-9.  Placement of fingers", else None."""
    m = CAPTION_RE.match(text.strip())
    if not m:
        return None
    return m.group(1), re.sub(r"\s+", " ", text.strip())


def is_page_number(t):
    t = t.strip()
    return bool(PAGENO_RE.match(t)) and len(t) <= 12


def running_lines(pages, body):
    """Indexes (page, line) of running headers, footers and page numbers.

    pages is a list of pages, each a list of (text, vertical fraction 0..1, font size).
    A line in the top or bottom band that recurs on several pages, digits folded, goes;
    so does a bare page number or a date footer.
    """
    seen = collections.defaultdict(set)
    folded = collections.defaultdict(set)
    for pi, lines in enumerate(pages):
        for text, yf, size in lines:
            t = text.strip()
            if t and (yf < BAND or yf > 1 - BAND):
                seen[("T" if yf < 0.5 else "B", label_key(t))].add(pi)
                folded[("T" if yf < 0.5 else "B", norm_key(t))].add(pi)
    need = max(2, min(3, len(pages) // 2))
    drop = set()
    for pi, lines in enumerate(pages):
        for li, (text, yf, size) in enumerate(lines):
            t = text.strip()
            if not t or not (yf < BAND or yf > 1 - BAND):
                continue
            band = "T" if yf < 0.5 else "B"
            if CHAPTER_LABEL_RE.match(t) and size < body * 0.98 and len(folded[(band, norm_key(t))]) >= 2:
                drop.add((pi, li))
            elif is_page_number(t) or (band == "B" and DATE_RE.match(t)):
                drop.add((pi, li))
            elif len(seen[(band, label_key(t))]) >= need and len(t) <= 100 and size <= body * 1.05:
                drop.add((pi, li))
    return drop


def cluster_rects(rects, gap=CLUSTER_GAP):
    """Merge rectangles (x0, y0, x1, y1) that lie within gap of each other: [(bbox, [indexes])]."""
    n = len(rects)
    parent = list(range(n))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    order = sorted(range(n), key=lambda i: rects[i][0])
    for a_pos, a in enumerate(order):
        ra = rects[a]
        for b in order[a_pos + 1:]:
            rb = rects[b]
            if rb[0] > ra[2] + gap:
                break
            if rb[1] <= ra[3] + gap and ra[1] <= rb[3] + gap:
                parent[find(a)] = find(b)
    groups = collections.defaultdict(list)
    for i in range(n):
        groups[find(i)].append(i)
    out = []
    for members in groups.values():
        out.append(((min(rects[i][0] for i in members), min(rects[i][1] for i in members),
                     max(rects[i][2] for i in members), max(rects[i][3] for i in members)), members))
    return sorted(out, key=lambda c: (c[0][1], c[0][0]))


def parse_pages(spec, count):
    m = re.fullmatch(r"(\d+)(?:-(\d+))?", spec.strip())
    if not m:
        raise SystemExit(f"--pages wants A or A-B, got {spec!r}")
    a = int(m.group(1))
    b = int(m.group(2) or a)
    if not 1 <= a <= b <= count:
        raise SystemExit(f"--pages {spec} is outside the document (1-{count})")
    return a - 1, b - 1


def page_skip_reason(texts, doc_index):
    """Why a page is not book text (cover, change notice, contents, authentication), or None."""
    joined = "\n".join(t.strip() for t in texts)
    words = len(joined.split())
    if doc_index == 0 and words < 120:
        return "cover"
    if re.search(r"by order of the secretary", joined, re.I):
        return "authentication"
    if doc_index < 25:
        if FRONT_RE.search(joined):
            return "change or distribution notice"
        top = [t.strip() for t in texts[:8]]
        if any(re.fullmatch(r"(table of )?contents", t, re.I) for t in top):
            return "table of contents"
        lines = [t for t in texts if t.strip()]
        ref = [t for t in lines if LEADER_RE.search(t) and len(t) > 12]
        if len(lines) >= 10 and len(ref) >= 0.45 * len(lines):
            return "table of contents"
        if sum(1 for t in lines if re.search(r"\.{5,}", t)) >= 3:
            return "table of contents"
    return None


# ---------------------------------------------------------------- page model

class Ln:
    """One visual line (after merging marker and text on the same baseline)."""

    __slots__ = ("x0", "y0", "x1", "y1", "size", "segs", "col", "drop")

    def __init__(self, bbox, size, segs, col=0):
        self.x0, self.y0, self.x1, self.y1 = bbox
        self.size = size
        self.segs = segs          # [(text, bold, italic)]
        self.col = col            # 0 left or only, 1 right, 2 spans both
        self.drop = False

    @property
    def text(self):
        return re.sub(r"\s+", " ", "".join(s[0] for s in self.segs)).strip()

    @property
    def h(self):
        return max(self.y1 - self.y0, 6.0)

    @property
    def bold(self):
        core = [s for s in self.segs if s[0].strip()]
        return bool(core) and all(s[1] for s in core)

    @property
    def cy(self):
        return (self.y0 + self.y1) / 2

    @property
    def cx(self):
        return (self.x0 + self.x1) / 2


def style_of(font, flags):
    f = font.lower()
    return (bool(flags & 16) or "bold" in f or "black" in f or "heavy" in f,
            bool(flags & 2) or "italic" in f or "oblique" in f)


def raw_lines(page):
    """Horizontal text lines of a page as Ln, in file order."""
    out = []
    for b in page.get_text("dict")["blocks"]:
        if b.get("type") != 0:
            continue
        for l in b["lines"]:
            dx, dy = l.get("dir", (1, 0))
            if abs(dy) > 0.2 or dx < 0:
                continue
            segs, weight = [], collections.Counter()
            for sp in l["spans"]:
                t = clean_text(sp["text"])
                if not t:
                    continue
                bo, it = style_of(sp["font"], sp["flags"])
                segs.append((t, bo, it))
                weight[round(sp["size"] * 2) / 2] += len(t.strip())
            if not segs or not "".join(s[0] for s in segs).strip():
                continue
            size = weight.most_common(1)[0][0] if weight else 10.0
            out.append(Ln(tuple(l["bbox"]), size, segs))
    return out


def detect_columns(lines, page_w):
    """Return the gutter x of a two-column page, or None."""
    body = [l for l in lines if l.x1 - l.x0 > 12]
    if len(body) < 14:
        return None
    best = None
    for m in range(int(page_w * 0.3), int(page_w * 0.7), 2):
        cross = sum(1 for l in body if l.x0 < m - 3 and l.x1 > m + 3)
        if best is None or cross < best[0] or (cross == best[0] and abs(m - page_w / 2) < abs(best[1] - page_w / 2)):
            best = (cross, m)
    cross, m = best
    left = [l for l in body if l.x1 <= m + 3]
    right = [l for l in body if l.x0 >= m - 3]
    if cross > 0.12 * len(body) or len(left) < 6 or len(right) < 6:
        return None
    ly = (min(l.y0 for l in left), max(l.y1 for l in left))
    ry = (min(l.y0 for l in right), max(l.y1 for l in right))
    overlap = min(ly[1], ry[1]) - max(ly[0], ry[0])
    if overlap < 0.4 * min(ly[1] - ly[0], ry[1] - ry[0]):
        return None
    return m


def assign_columns(lines, gutter):
    for l in lines:
        if gutter is None:
            l.col = 0
        elif l.x1 <= gutter + 3:
            l.col = 0
        elif l.x0 >= gutter - 3:
            l.col = 1
        else:
            l.col = 2


def merge_rows(lines):
    """Join pieces that share a baseline (a list marker and its text) into one line."""
    rows = []
    for l in sorted(lines, key=lambda l: (l.x0, l.y0)):
        for r in reversed(rows):
            if r.col == l.col and abs(r.cy - l.cy) < 0.3 * max(r.h, l.h) and -2 <= l.x0 - r.x1 <= 30:
                gap = l.x0 - r.x1
                r.segs = r.segs + ([(" ", False, False)] if gap > 1.0 else []) + l.segs
                if len(l.text) > len(r.text) - len(l.text):
                    r.size = l.size if len(l.text) >= 3 else r.size
                r.x1 = max(r.x1, l.x1)
                r.y0, r.y1 = min(r.y0, l.y0), max(r.y1, l.y1)
                break
        else:
            rows.append(Ln((l.x0, l.y0, l.x1, l.y1), l.size, list(l.segs), l.col))
    return rows


def order_items(items, two_col):
    """Reading order: top to bottom, left column before right between spanning items."""
    items = sorted(items, key=lambda i: (i.y0, i.x0))
    if not two_col:
        return items
    out, buf = [], [[], []]

    def flush():
        for c in (0, 1):
            out.extend(sorted(buf[c], key=lambda i: (i.y0, i.x0)))
            buf[c] = []

    for it in items:
        if it.col == 2:
            flush()
            out.append(it)
        else:
            buf[it.col].append(it)
    flush()
    return out


# ---------------------------------------------------------------- inline markup

def render_segs(segs):
    """Segments (text, bold, italic) as Markdown, emphasis wrapped around words only."""
    segs = [s for s in segs if s[0]]
    for k in range(1, len(segs) - 1):
        if not segs[k][0].strip() and segs[k - 1][1:] == segs[k + 1][1:]:
            segs[k] = (segs[k][0],) + segs[k - 1][1:]
    merged = []
    for t, b, i in segs:
        if merged and merged[-1][1:] == (b, i):
            merged[-1] = (merged[-1][0] + t, b, i)
        else:
            merged.append((t, b, i))
    out = []
    for t, b, i in merged:
        t = t.replace("*", "\\*")
        if not t.strip() or not (b or i):
            out.append(t)
            continue
        core = t.strip()
        lead, trail = t[:len(t) - len(t.lstrip())], t[len(t.rstrip()):]
        mark = "***" if b and i else "**" if b else "*"
        out.append(f"{lead}{mark}{core}{mark}{trail}")
    s = "".join(out)
    return re.sub(r"\s+", " ", s).strip()


def unbold(segs):
    """Markdown of segments; a callout body set entirely in bold loses the bold."""
    if segs and all(s[1] for s in segs if s[0].strip()):
        segs = [(t, False, i) for t, _, i in segs]
    return render_segs(segs)


def segs_plain(segs):
    return re.sub(r"\s+", " ", "".join(s[0] for s in segs)).strip()


def strip_prefix(segs, n):
    """Drop the first n characters (of the whitespace-collapsed text) from segments."""
    out, skip = [], n
    text = "".join(s[0] for s in segs)
    lead = len(text) - len(text.lstrip())
    skip += lead
    for t, b, i in segs:
        if skip >= len(t):
            skip -= len(t)
            continue
        out.append((t[skip:], b, i))
        skip = 0
    while out and not out[0][0].strip():
        out.pop(0)
    if out:
        out[0] = (out[0][0].lstrip(), out[0][1], out[0][2])
    return out


def append_lines(segs, nxt, compounds):
    """Add a wrapped line to a paragraph, rejoining a hyphenated word."""
    if not segs:
        return list(nxt)
    prev_text = segs_plain(segs)
    how = join_decision(prev_text, segs_plain(nxt), compounds)
    segs = list(segs)
    if how == "drop":
        while segs and not segs[-1][0].strip():
            segs.pop()
        t, b, i = segs[-1]
        segs[-1] = (t.rstrip()[:-1], b, i)
        return segs + list(nxt)
    if how == "keep":
        while segs and not segs[-1][0].strip():
            segs.pop()
        return segs + list(nxt)
    return segs + [(" ", False, False)] + list(nxt)


# ---------------------------------------------------------------- page analysis

class Ctx:
    """Document-wide numbers every page needs."""

    def __init__(self, body, compounds):
        self.body = body
        self.compounds = compounds


class PageGeom:
    def __init__(self, lines, page_w):
        long_ = [l for l in lines if len(l.text) >= 30] or lines
        xs = sorted(l.x0 for l in long_)
        x1s = sorted(l.x1 for l in long_)
        self.margin = xs[len(xs) // 20] if xs else 0.0
        self.right = x1s[int(len(x1s) * 0.9)] if x1s else page_w
        self.width = max(self.right - self.margin, 50.0)


def build_blocks(items, ctx, geom, heading_info):
    """Turn ordered items (lines, figures, tables, callout boxes) into blocks.

    heading_info(line) returns a heading kind for a line that opens a heading group.
    """
    blocks = []
    cur = None
    prev = None
    pending = None
    i = 0
    n = len(items)
    while i < n:
        it = items[i]
        i += 1
        if not isinstance(it, Ln):
            cur = None
            prev = None
            pending = None
            blocks.append(it.block)
            continue
        text = it.text
        if not text:
            continue
        kind = heading_info(it)
        group = [it]
        if kind:
            while kind == "num" and i < n and isinstance(items[i], Ln) and items[i].bold and len(group) < 3 \
                    and items[i].col == it.col and items[i].y0 - group[-1].y1 < 0.6 * items[i].h \
                    and not re.search(r"[.:;]$", group[-1].text) and not parse_marker(items[i].text) \
                    and not PARA_NUM_RE.match(items[i].text):
                group.append(items[i])
                i += 1
            while kind != "num" and i < n and isinstance(items[i], Ln) and heading_info(items[i], follow=True) \
                    and items[i].y0 - group[-1].y1 < 0.9 * items[i].h and items[i].col == it.col \
                    and (abs(items[i].size - group[-1].size) < 0.6
                         or (len(group) == 1 and CHAPTER_LABEL_RE.match(group[0].text))):
                group.append(items[i])
                i += 1
            parts = [g.text for g in group]
            if len(parts) > 1 and CHAPTER_LABEL_RE.match(parts[0]):
                title = parts[0] + ". " + join_lines(parts[1:], ctx.compounds)
            else:
                title = join_lines(parts, ctx.compounds)
            if len(title) > 140:
                kind = None
                i -= len(group) - 1
                group = [it]
        if kind:
            blocks.append({"k": "h", "text": title, "size": max(g.size for g in group), "kind": kind,
                           "num": kind == "num", "label": bool(CHAPTER_LABEL_RE.match(parts[0]))})
            cur = prev = pending = None
            continue
        lead = callout_leader(text)
        if lead and (len(text) <= 12 or lead[1]):
            kw, rest = lead
            if rest:
                n_strip = len(text) - len(rest)
                segs = strip_prefix(it.segs, n_strip)
                cur = {"k": "p", "segs": segs, "call": kw, "x0": it.x0}
                blocks.append(cur)
                pending = None
            else:
                pending = kw
                cur = None
            prev = it
            continue
        mk = parse_marker(text)
        if mk:
            kindm, label, rest = mk
            n_strip = len(text) - len(rest)
            rest_segs = strip_prefix(it.segs, n_strip)
            if kindm != "bullet":
                rest_segs = [(label + " ", False, False)] + rest_segs
            cur = {"k": "li", "segs": rest_segs, "mk": kindm, "label": label, "x0": it.x0,
                   "rel": it.x0 - geom.margin}
            blocks.append(cur)
            prev = it
            pending = None
            continue
        gap = it.y0 - prev.y1 if prev is not None else 99
        short_end = (prev is not None and prev.x1 < geom.right - 0.12 * geom.width
                     and re.search(r"[.!?:”\"]$", prev.text) is not None)
        new = cur is None or prev is None or prev.col != it.col or gap > 0.35 * it.h or short_end
        if new:
            cur = {"k": "p", "segs": list(it.segs), "x0": it.x0}
            if pending:
                cur["call"] = pending
                pending = None
            blocks.append(cur)
        else:
            cur["segs"] = append_lines(cur["segs"], it.segs, ctx.compounds)
        prev = it
    return blocks


def assign_depth(blocks):
    """One level of nesting: a list item whose marker sits further in than the run's first."""
    base = None
    for b in blocks:
        if b["k"] == "li":
            base = b["rel"] if base is None else min(base, b["rel"])
            b["depth"] = 1 if b["rel"] - base >= INDENT_STEP else 0
        else:
            base = None


def render_blocks(blocks, prefix=""):
    """Markdown lines for blocks; the caller adds the blank lines between."""
    out = []
    prev_li = False
    for b in blocks:
        k = b["k"]
        if k == "li":
            text = render_segs(b["segs"])
            if b["mk"] == "num":
                num = re.match(r"\d+", b["label"]).group(0)
                text = re.sub(r"^\d+[.)]\s*", "", text)
                line = "    " * b["depth"] + f"{num}. {text}"
            else:
                line = "    " * b["depth"] + f"- {text}"
            if not prev_li and out:
                out.append("")
            out.append(line)
            prev_li = True
            continue
        if out:
            out.append("")
        prev_li = False
        if k == "h":
            out.append("#" * b["level"] + " " + b["text"])
        elif k == "p":
            text = render_segs(b["segs"])
            if b.get("call"):
                text = f"**{b['call']}** {unbold(b['segs'])}"
                out.append("> " + text)
            else:
                out.append(text)
        elif k == "q":
            for ib in b["blocks"]:
                if ib["k"] in ("p", "li") and ib["segs"] and all(x[1] for x in ib["segs"] if x[0].strip()):
                    ib["segs"] = [(t, False, i) for t, _, i in ib["segs"]]
            inner = render_blocks(b["blocks"])
            if inner and b["blocks"] and b["blocks"][0]["k"] == "p":
                inner[0] = f"**{b['kw']}** " + inner[0]
            else:
                inner.insert(0, f"**{b['kw']}**")
                inner.insert(1, "")
            out.extend(("> " + l).rstrip() for l in inner)
        elif k == "tbl":
            out.extend(b["md"])
        elif k == "fig":
            out.append(f"![{b['caption']}](fig:{b['id']})")
    return out


# ---------------------------------------------------------------- tables, callout boxes, figures

class Item:
    """A non-text thing in the page flow: a table, figure or callout box."""

    def __init__(self, rect, block, col=2):
        self.x0, self.y0, self.x1, self.y1 = rect
        self.block = block
        self.col = col


def table_blocks(page, gutter):
    """Pipe tables of a page and their rectangles."""
    out = []
    try:
        found = page.find_tables().tables
    except Exception:
        return out
    for t in found:
        rows = t.extract()
        if len(rows) < 2 or not rows[0] or len(rows[0]) < 2:
            continue
        cells = [c for r in rows for c in r]
        filled = [c for c in cells if c and c.strip()]
        if len(filled) < 0.5 * len(cells) or len(filled) < 4:
            continue
        ncol = max(len(r) for r in rows)

        def cell(c):
            c = clean_text(c or "")
            c = re.sub(r"-\n(?=[a-z])", "", c)
            return re.sub(r"\s+", " ", c).strip().replace("|", "\\|").replace("*", "\\*")

        md = []
        for ri, r in enumerate(rows):
            r = list(r) + [""] * (ncol - len(r))
            md.append("| " + " | ".join(cell(c) for c in r) + " |")
            if ri == 0:
                md.append("|" + "---|" * ncol)
        out.append((tuple(t.bbox), md))
    return out


def inside(l, rect, pad=2.0):
    return rect[0] - pad <= l.cx <= rect[2] + pad and rect[1] - pad <= l.cy <= rect[3] + pad


def drawing_rects(page):
    """Rectangles of the page's vector drawings as (x0, y0, x1, y1).

    A drawing of a few items is split into its items, because a stroked path of several
    boxes has one bounding rectangle that covers everything between them.
    """
    out = []
    for d in page.get_drawings():
        items = d["items"]
        if 1 < len(items) <= 6 and all(i[0] == "re" for i in items):
            for i in items:
                r = i[1]
                out.append((r.x0, r.y0, r.x1, r.y1))
        else:
            r = d["rect"]
            out.append((r.x0, r.y0, r.x1, r.y1))
    return out


def graphics(page, tables, callout_boxes):
    """Rectangles of images and drawings that could be part of a figure."""
    pw, ph = page.rect.width, page.rect.height
    rects, kinds = [], []
    for im in page.get_image_info():
        r = tuple(im["bbox"])
        w, h = r[2] - r[0], r[3] - r[1]
        if w < 2 or h < 2 or w * h > 0.9 * pw * ph:
            continue
        rects.append(r)
        kinds.append("img")
    for r in drawing_rects(page):
        w, h = r[2] - r[0], r[3] - r[1]
        if w * h > 0.5 * pw * ph and w > 0.8 * pw:
            continue
        if min(w, h) <= 2.5 and max(w, h) >= 0.45 * pw:
            continue
        if any(t[0] - 2 <= r[0] and r[2] <= t[2] + 2 and t[1] - 2 <= r[1] and r[3] <= t[3] + 2 for t in tables):
            continue
        if any(b[0] - 2 <= r[0] and r[2] <= b[2] + 2 and b[1] - 2 <= r[1] and r[3] <= b[3] + 2 for b in callout_boxes):
            continue
        rects.append(r)
        kinds.append("draw")
    return rects, kinds


def callout_rects(page, lines):
    """Drawn boxes that hold a callout keyword: [(rect, keyword line)]."""
    pw, ph = page.rect.width, page.rect.height
    boxes = []
    cands = []
    for r in drawing_rects(page):
        w, h = r[2] - r[0], r[3] - r[1]
        if w >= 100 and h >= 25 and w * h < 0.5 * pw * ph:
            cands.append(r)
    for l in lines:
        lead = callout_leader(l.text)
        if not lead or lead[1]:
            continue
        fit = [c for c in cands if inside(l, c) and c[3] - c[1] > l.h * 1.5]
        if fit:
            rect = min(fit, key=lambda c: (c[2] - c[0]) * (c[3] - c[1]))
            boxes.append((rect, l, lead[0]))
    return boxes


def find_figures(page_no, lines, rects, kinds, body, two_col, page_w, right):
    """Figures of a page: dicts with box, id (None without a caption), caption, cap_lines, labels.

    A caption "Figure X-Y." claims the graphics between the text above it and itself (or,
    failing that, between itself and the text below). Graphics left over, in clusters big
    enough to be a picture, become figures without a caption.
    """
    clusters = cluster_rects(rects)
    member_of = {}
    significant = set()
    for ci, (bbox, members) in enumerate(clusters):
        for m in members:
            member_of[m] = ci
        w, h = bbox[2] - bbox[0], bbox[3] - bbox[1]
        if any(kinds[m] == "img" for m in members) or (w >= 25 and h >= 25) or len(members) >= 4:
            significant.add(ci)
    live = [m for m in range(len(rects)) if member_of[m] in significant]
    used = set()

    def in_graphic(l):
        return any(inside(l, rects[m], 1.0) for m in live)

    def boundary(l):
        t = l.text
        if is_caption(l):
            return True
        if in_graphic(l):
            return False
        return (len(t) >= 25 or l.size >= body * HEAD_RATIO or numbered_heading(t, l.bold)
                or (len(t) >= 10 and t.endswith(".")))

    figs, captions_seen, unmatched = [], 0, 0
    def is_caption(l):
        """A caption stands alone; a text line that starts "Figure 4-25. Direct all ..." runs on."""
        if l.drop or not parse_caption(l.text):
            return False
        core = [x for x in l.segs if x[0].strip()]
        total = sum(len(x[0].strip()) for x in core) or 1
        if core and (sum(len(x[0].strip()) for x in core if x[2]) >= 0.6 * total
                     or sum(len(x[0].strip()) for x in core if x[1]) >= 0.6 * total):
            return True
        if l.x1 >= right - 4 and len(l.text) > 40:
            return False
        return not any(o is not l and o.col == l.col and 0 <= l.y0 - o.y1 < 0.35 * l.h
                       and not re.search(r"[.!?:]$", o.text) for o in lines)

    caps = sorted((l for l in lines if is_caption(l)), key=lambda l: l.y0)
    for cap in caps:
        captions_seen += 1
        fid, _ = parse_caption(cap.text)
        cap_lines = [cap]
        for l in sorted(lines, key=lambda l: l.y0):
            last = cap_lines[-1]
            if l is cap or l.y0 < last.y1 - 2 or l.col != cap.col:
                continue
            if l.y0 - last.y1 < 0.35 * l.h and not re.search(r"[.!?]$", last.text) and len(cap_lines) < 3 \
                    and not parse_caption(l.text):
                cap_lines.append(l)
        caption = join_lines([c.text for c in cap_lines])
        col_rng = None
        if two_col and cap.col != 2:
            col_rng = (page_w / 2 * cap.col, page_w / 2 * (cap.col + 1))

        def pick(lo, hi):
            got = []
            for m in live:
                if m in used:
                    continue
                r = rects[m]
                if col_rng and not (r[0] < col_rng[1] and r[2] > col_rng[0]):
                    continue
                if lo - 3 <= (r[1] + r[3]) / 2 <= hi + 3:
                    got.append(m)
            return got

        others = [l for l in lines if l not in cap_lines and (not col_rng or l.col in (cap.col, 2))]
        above = [l.y1 for l in others if boundary(l) and l.y1 <= cap.y0 + 2]
        lim = max(above) if above else 0.0
        win = pick(lim, cap.y0)
        side = "above"
        if not win:
            bot = cap_lines[-1].y1
            below = [l.y0 for l in others if boundary(l) and l.y0 >= bot - 2]
            lim = min(below) if below else 1e9
            win = pick(bot, lim)
            side = "below"
        if not win:
            unmatched += 1
            print(f"caption without a graphic: page {page_no}: {caption}", file=sys.stderr)
            continue
        used.update(win)
        box = [min(rects[m][0] for m in win), min(rects[m][1] for m in win),
               max(rects[m][2] for m in win), max(rects[m][3] for m in win)]
        if side == "above":
            box[3] = max(box[1] + 1, min(box[3], cap.y0 - 0.5))
            if box[3] - lim > 20:
                box[1] = max(box[1], lim + 0.5)
        else:
            box[1] = min(box[3] - 1, max(box[1], cap_lines[-1].y1 + 0.5))
            if lim - box[1] > 20:
                box[3] = min(box[3], lim - 0.5)
        figs.append({"box": box, "id": fid, "caption": caption, "cap_lines": cap_lines, "side": side})

    for ci in sorted(significant):
        rest = [m for m in clusters[ci][1] if m not in used]
        if not rest:
            continue
        box = [min(rects[m][0] for m in rest), min(rects[m][1] for m in rest),
               max(rects[m][2] for m in rest), max(rects[m][3] for m in rest)]
        w, h = box[2] - box[0], box[3] - box[1]
        if min(w, h) >= MIN_FIG and (any(kinds[m] == "img" for m in rest) or len(rest) >= 6):
            figs.append({"box": box, "id": None, "caption": "", "cap_lines": [], "side": "none"})
            used.update(rest)

    for f in figs:
        b = f["box"]
        labels = []
        for l in lines:
            if l in f["cap_lines"] or l.drop:
                continue
            if b[0] - 6 <= l.cx <= b[2] + 6 and b[1] - 6 <= l.cy <= b[3] + 6 and not boundary(l):
                labels.append(l)
        for l in labels:
            b[0], b[1] = min(b[0], l.x0), min(b[1], l.y0)
            b[2], b[3] = max(b[2], l.x1), max(b[3], l.y1)
        if f["side"] == "above":
            b[3] = min(b[3], f["cap_lines"][0].y0 - 0.5)
        f["labels"] = labels
    figs.sort(key=lambda f: (f["box"][1], f["box"][0]))
    return figs, captions_seen, unmatched


# ---------------------------------------------------------------- document

def chapter_entries(doc, first, last):
    """Chapter-level entries of the PDF outline: [(page index, title)], or [] if it has none.

    Entries that share a page are a contents page's links, not chapters, and are ignored.
    """
    toc = doc.get_toc()
    pat = re.compile(r"^\W*(chapter|appendix|part)\b", re.I)
    named = re.compile(r"^\W*(preface|foreword|introduction|glossary|references|bibliography|appendix\b.*)\W*$", re.I)
    levels = collections.Counter(e[0] for e in toc if pat.match(e[1]))
    if not levels:
        return []
    level = levels.most_common(1)[0][0]
    ents = [(e[2] - 1, e[1].strip()) for e in toc
            if e[0] == level and e[2] >= 1 and (pat.match(e[1]) or named.match(e[1]))]
    by_page = collections.Counter(p for p, _ in ents)
    ents = [(p, t) for p, t in ents if by_page[p] == 1 and first <= p <= last]
    return ents if len(ents) >= 3 else []


def index_ranges(doc, last):
    """Page ranges the outline calls the index."""
    toc = doc.get_toc()
    out = []
    for k, e in enumerate(toc):
        if re.fullmatch(r"\W*index\W*", e[1], re.I) and e[2] >= 1:
            end = last
            for f in toc[k + 1:]:
                if f[0] <= e[0] and f[2] >= 1:
                    end = f[2] - 2
                    break
            out.append((e[2] - 1, end))
    return out


def contents_ranges(doc, last):
    """Page ranges the outline calls the table of contents."""
    toc = doc.get_toc()
    out = []
    for k, e in enumerate(toc):
        if re.search(r"^\W*((first aid )?table of )?contents\W*$|table of contents", e[1], re.I) and e[2] >= 1:
            end = last
            for f in toc[k + 1:]:
                if f[2] > e[2]:
                    end = f[2] - 2
                    break
            out.append((e[2] - 1, end))
    return out


def toks(s):
    return set(re.findall(r"[a-z0-9]+", s.lower()))


def convert(doc, first, last, auto_skip, log):
    npages = last - first + 1
    pages = {}
    for pn in range(first, last + 1):
        page = doc[pn]
        if page.rotation:
            log(f"page {pn + 1}: rotated {page.rotation} degrees, boxes may be off")
        pages[pn] = raw_lines(page)

    # body size and running lines
    sizes = collections.Counter()
    for ls in pages.values():
        for l in ls:
            sizes[l.size] += len(l.text)
    body = sizes.most_common(1)[0][0] if sizes else 10.0
    order = list(range(first, last + 1))
    feed = []
    for pn in order:
        h = doc[pn].rect.height
        feed.append([(l.text, l.cy / h, l.size) for l in pages[pn]])
    drop = running_lines(feed, body)
    removed_running = len(drop)
    for k, pn in enumerate(order):
        pages[pn] = [l for j, l in enumerate(pages[pn]) if (k, j) not in drop
                     and not re.fullmatch(r"this page intentionally left blank\.?", l.text, re.I)]

    # which pages are book text
    skipped = {}
    if auto_skip:
        for a, b in index_ranges(doc, last):
            for pn in range(max(a, first), min(b, last) + 1):
                skipped[pn] = "index"
        for a, b in contents_ranges(doc, last):
            for pn in range(max(a, first), min(b, last) + 1):
                skipped[pn] = "table of contents"
        for pn in order:
            if pn not in skipped:
                why = page_skip_reason([l.text for l in sorted(pages[pn], key=lambda l: (l.y0, l.x0))], pn)
                if why:
                    skipped[pn] = why
    kept = [pn for pn in order if pn not in skipped]
    chapters = chapter_entries(doc, first, last)
    chapters = [(p, t) for p, t in chapters if p in kept]
    chapter_pages = dict(chapters)

    sizes = collections.Counter()
    for pn in kept:
        for l in pages[pn]:
            sizes[l.size] += len(l.text)
    body = sizes.most_common(1)[0][0] if sizes else body

    compounds = set()
    for pn in kept:
        for l in pages[pn]:
            for m in re.finditer(r"\b[a-z]+(?:-[a-z]+)+\b", l.text[:-1] if l.text.endswith("-") else l.text):
                compounds.add(m.group(0))
    ctx = Ctx(body, frozenset(compounds))

    def heading_info(l, follow=False):
        """Heading kind of a line ('size' or 'num'), or None. follow: may it continue a heading group."""
        t = l.text
        big = (l.size >= body * HEAD_RATIO and len(t) <= 100 and not parse_marker(t)
               and "http" not in t and "@" not in t)
        if follow:
            return "size" if big else None
        if big or (CHAPTER_LABEL_RE.match(t) and l.size >= body):
            return "size"
        if numbered_heading(t, l.bold, l.size >= body * 1.05):
            return "num"
        return None

    all_blocks = []          # (page, block)
    figures = []
    stats = collections.Counter()
    footnotes = []
    used_ids = set()

    for pn in kept:
        page = doc[pn]
        pw = page.rect.width
        raw = pages[pn]
        gutter = detect_columns(raw, pw)
        assign_columns(raw, gutter)
        lines = merge_rows(raw)
        stats["two_column_pages"] += 1 if gutter else 0
        geom = PageGeom(lines, pw)

        # footnotes: small text at the foot of the page that starts with a note mark
        ph = page.rect.height
        for l in lines:
            if l.cy > 0.8 * ph and l.size <= body * 0.88 and re.match(r"^[\d*†‡§]{1,2}\s?\S", l.text) \
                    and len(l.text) > 20 and not l.text.isupper():
                l.drop = True
                footnotes.append((pn + 1, l.text))

        tabs = table_blocks(page, gutter) if page.get_drawings() else []
        tab_rects = [t[0] for t in tabs]
        for l in lines:
            if any(inside(l, r, 1.0) for r in tab_rects):
                l.drop = True

        boxes = callout_rects(page, [l for l in lines if not l.drop])
        box_rects = [b[0] for b in boxes]
        rects, kinds = graphics(page, tab_rects, box_rects)
        figs, caps_seen, unmatched = find_figures(pn + 1, [l for l in lines if not l.drop], rects, kinds, body,
                                                  gutter is not None, pw, geom.right)
        stats["captions"] += caps_seen
        stats["captions_without_graphic"] += unmatched
        for f in figs:
            for l in f["cap_lines"] + f["labels"]:
                l.drop = True

        items = []
        # callout boxes: their lines become a sub-flow
        for rect, kwline, kw in boxes:
            body_lines = [l for l in lines if not l.drop and l is not kwline and inside(l, rect, 1.0)]
            kwline.drop = True
            for l in body_lines:
                l.drop = True
            sub = order_items(body_lines, False)
            inner = build_blocks(sub, ctx, geom, lambda l, follow=False: None)
            assign_depth(inner)
            if inner:
                items.append(Item(rect, {"k": "q", "kw": kw, "blocks": inner}))
        for rect, md in tabs:
            col = 2 if not gutter else (0 if rect[2] <= gutter + 3 else 1 if rect[0] >= gutter - 3 else 2)
            items.append(Item(rect, {"k": "tbl", "md": md}, col))
        for f in figs:
            b = f["box"]
            fid = f["id"]
            if fid is None:
                fid = f"p{pn + 1}-{sum(1 for g in figures if g['page'] == pn + 1 and g['auto']) + 1}"
            fid = re.sub(r"[^0-9A-Za-z.-]", "", fid) or "x"
            base, k = fid, 2
            while fid in used_ids:
                fid = f"{base}-{k}"
                k += 1
            used_ids.add(fid)
            pad = 3.0
            box = [max(0.0, b[0] - pad), max(0.0, b[1] - pad), min(pw, b[2] + pad), min(ph, b[3] + pad)]
            if f["side"] == "above":
                box[3] = min(box[3], f["cap_lines"][0].y0 - 0.5)
            col = 2 if not gutter else (0 if box[2] <= gutter + 3 else 1 if box[0] >= gutter - 3 else 2)
            cap = f["caption"].replace("[", "(").replace("]", ")")
            figures.append({"id": fid, "page": pn + 1, "box": [round(v, 1) for v in box],
                            "auto": f["id"] is None, "labels": [l.text for l in f["labels"]]})
            items.append(Item(tuple(box), {"k": "fig", "id": fid, "caption": cap}, col))
            stats["figures_captioned" if f["id"] else "figures_uncaptioned"] += 1
        flow = [l for l in lines if not l.drop]
        # a drawn callout keyword line that sits outside a box stays a flow line
        items.extend(flow)

        title_here = chapter_pages.get(pn)

        ordered = order_items(items, gutter is not None)
        blocks = build_blocks(ordered, ctx, geom, heading_info)
        # chapter titles from the outline
        if title_here is not None:
            want = toks(title_here)
            hit = None
            for b in blocks:
                if b["k"] == "h" and b["kind"] == "size" and len(toks(b["text"]) & want) >= 0.6 * len(toks(b["text"])) \
                        and toks(b["text"]):
                    hit = b
                    break
            if hit is None:
                hit = {"k": "h", "text": title_here, "size": 99.0, "kind": "size", "num": False, "label": False}
                blocks.insert(0, hit)
            hit["kind"] = "chapter"
        # list depth
        assign_depth(blocks)
        for k, b in enumerate(blocks):
            b["first"] = k == 0
            all_blocks.append((pn + 1, b))
        stats["list_items"] += sum(1 for b in blocks if b["k"] == "li")
        stats["tables"] += len(tabs)
        stats["callouts"] += sum(1 for b in blocks if b["k"] == "q" or (b["k"] == "p" and b.get("call")))

    # heading levels: chapters first, then sizes largest to smallest, numbered paragraphs last
    if not chapter_pages:
        label_sizes = [b["size"] for _, b in all_blocks if b["k"] == "h" and b["label"]]
        if label_sizes:
            for _, b in all_blocks:
                if b["k"] == "h" and b["kind"] == "size" and b["size"] >= min(label_sizes):
                    b["kind"] = "chapter"
    keys = set()
    for _, b in all_blocks:
        if b["k"] == "h":
            keys.add("chapter" if b["kind"] == "chapter" else ("num" if b["num"] else b["size"]))
    ordered_keys = [k for k in ["chapter"] if k in keys] + sorted((k for k in keys if isinstance(k, float)), reverse=True) \
        + [k for k in ["num"] if k in keys]
    level = {k: min(i + 1, 3) for i, k in enumerate(ordered_keys)}
    for _, b in all_blocks:
        if b["k"] == "h":
            b["level"] = level["chapter" if b["kind"] == "chapter" else ("num" if b["num"] else b["size"])]
            stats[f"headings_l{b['level']}"] += 1

    # paragraphs that run across a page break
    merged = []
    for pn, b in all_blocks:
        if merged and b.get("first") and b["k"] in ("p", "li") and not b.get("call") and merged[-1][1]["k"] in ("p", "li") \
                and merged[-1][0] != pn:
            tail = segs_plain(merged[-1][1]["segs"])
            head = segs_plain(b["segs"])
            if b["k"] == "p" and head[:1].islower() and tail and tail[-1] not in ".!?:;”\"":
                merged[-1][1]["segs"] = append_lines(merged[-1][1]["segs"], b["segs"], ctx.compounds)
                stats["page_joins"] += 1
                continue
        merged.append((pn, b))
    all_blocks = [m for m in merged if not (m[1]["k"] == "p" and len(re.sub(r"\W", "", segs_plain(m[1]["segs"]))) < 2)]

    stats["pages_kept"] = len(kept)
    stats["pages_skipped"] = len(skipped)
    stats["running_lines_removed"] = removed_running
    stats["chapters_from_outline"] = len(chapter_pages)
    return [b for _, b in all_blocks], figures, footnotes, skipped, stats


def final_markdown(blocks):
    """Whole-document Markdown with front matter."""
    body = render_blocks(blocks)
    text = "\n".join(body)
    text = re.sub(r"\n{3,}", "\n\n", text).strip("\n")
    return '+++\nlang = "en"\nmachine = false\n+++\n\n' + text + "\n"


def toml_str(s):
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'


def figures_toml(figs):
    out = []
    for f in figs:
        out.append("[[figure]]")
        out.append(f"id = {toml_str(f['id'])}")
        out.append(f"page = {f['page']}")
        out.append("box = [" + ", ".join(f"{v:.1f}" for v in f["box"]) + "]")
        if f["labels"]:
            words = " | ".join(f["labels"])[:160].replace("\n", " ")
            out.append("# text inside the figure (not translated): " + words)
        out.append("")
    return "\n".join(out)


def book_toml(sha, meta, pages):
    hint = (meta.get("title") or "").strip()
    lines = []
    if hint:
        lines.append(f"# the PDF calls itself {hint!r}; {pages} pages")
    lines += ['title = ""', 'subtitle = ""', 'publisher = ""', "year = 0", 'licence = ""', "",
              "[source]", 'url = ""', f'sha256 = "{sha}"', ""]
    return "\n".join(lines)


def sha256_of(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def render_previews(doc, figs, outdir):
    import pymupdf
    outdir.mkdir(parents=True, exist_ok=True)
    for f in figs:
        page = doc[f["page"] - 1]
        pix = page.get_pixmap(clip=pymupdf.Rect(*f["box"]), dpi=100)
        pix.save(str(outdir / f"{f['id']}.png"))


def main(argv=None):
    ap = argparse.ArgumentParser(description="Draft a Varu book from a PDF (a person tidies the result).")
    ap.add_argument("source", nargs="?")
    ap.add_argument("--id", help="book id: the folder name under books/")
    ap.add_argument("--pages", help="A-B (1-based). Disables the automatic skipping of cover, notices and contents")
    ap.add_argument("--out", default=str(Path(__file__).resolve().parent.parent / "books"))
    ap.add_argument("--preview", help="folder for a PNG of each figure's crop")
    ap.add_argument("--force", action="store_true", help="overwrite an existing en.md")
    ap.add_argument("--self-test", action="store_true")
    args = ap.parse_args(argv)
    if args.self_test:
        self_test()
        return 0
    if not args.source or not args.id:
        ap.error("SOURCE.pdf and --id are required")
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", args.id):
        ap.error("--id must be lowercase letters, digits and hyphens")
    try:
        import pymupdf
    except ImportError:
        raise SystemExit("PyMuPDF is missing: see the setup in the header of this file")
    src = Path(args.source)
    dest = Path(args.out) / args.id
    md_path = dest / "en.md"
    if md_path.exists() and not args.force:
        raise SystemExit(f"{md_path} exists; pass --force to overwrite it")

    started = time.time()
    doc = pymupdf.open(str(src))

    def log(msg):
        print(msg, file=sys.stderr)

    if args.pages:
        first, last = parse_pages(args.pages, doc.page_count)
    else:
        first, last = 0, doc.page_count - 1
    blocks, figures, footnotes, skipped, stats = convert(doc, first, last, not args.pages, log)
    for pn, why in sorted(skipped.items()):
        log(f"skipped page {pn + 1}: {why}")
    dest.mkdir(parents=True, exist_ok=True)
    md_path.write_text(final_markdown(blocks), encoding="utf-8")
    (dest / "figures.toml").write_text(figures_toml(figures), encoding="utf-8")
    book = dest / "book.toml"
    if book.exists():
        log(f"{book} exists, left as it is")
    else:
        book.write_text(book_toml(sha256_of(src), doc.metadata or {}, doc.page_count), encoding="utf-8")
    if footnotes:
        (dest / "footnotes.txt").write_text("".join(f"p{p}: {t}\n" for p, t in footnotes), encoding="utf-8")
    if args.preview:
        render_previews(doc, figures, Path(args.preview))
    print(f"{src.name}: {stats['pages_kept']} pages kept, {stats['pages_skipped']} skipped, "
          f"{time.time() - started:.1f} s")
    for k in sorted(stats):
        print(f"  {k}: {stats[k]}")
    print(f"  footnotes_set_aside: {len(footnotes)}")
    print(f"  wrote {md_path}")
    return 0


# ---------------------------------------------------------------- self test

def self_test():
    # hyphen joins
    assert join_lines(["The airway is ob-", "structed by the tongue."]) == "The airway is obstructed by the tongue."
    assert join_lines(["Use the mouth-to-", "nose method"], {"mouth-to-nose"}) == "Use the mouth-to-nose method"
    assert join_lines(["Use the mouth-to-", "nose method"]) == "Use the mouth-tonose method"
    assert join_lines(["a well-", "Known name"]) == "a well- Known name"
    assert join_lines(["range 1 -", "2 hours"]) == "range 1 - 2 hours"
    assert join_lines(["two", "words"]) == "two words"
    assert join_decision("dash --", "x") == "space"

    # running headers and footers on synthetic pages
    hdr = "FM 4-25.11/NTRP 4-02.1/AFMAN 44-163(I)"
    pages = []
    for p in range(8):
        pages.append([(hdr, 0.04, 10.0), ("Body text of page %d is long enough." % p, 0.4, 10.0),
                      ("CHAPTER %d" % p, 0.07, 10.0), ("2-%d" % (p + 10), 0.96, 10.0)])
    pages[3].append(("Table 1 continued on page", 0.05, 10.0))
    drop = running_lines(pages, 10.0)
    for p in range(8):
        assert (p, 0) in drop and (p, 3) in drop
        assert (p, 1) not in drop and (p, 2) not in drop
    assert (3, 4) not in drop
    heads = [[("Chapter 1", 0.06, 9.0), ("text", 0.5, 10.0)] for _ in range(4)] + [[("Chapter 2", 0.06, 10.0)]]
    drop = running_lines(heads, 10.0)
    assert all((p, 0) in drop for p in range(4)) and (4, 0) not in drop
    small = [[("Chapter 1", 0.06, 9.0)], [("Chapter 2", 0.06, 9.0)]]
    assert running_lines(small, 10.0) == {(0, 0), (1, 0)}
    big = [[("Heading", 0.03, 14.0)] for _ in range(6)]
    assert not running_lines(big, 10.0)
    foot = [[("21 January 2016", 0.96, 10.0)], [("TC 4-02.1", 0.96, 10.0)], [("Real text", 0.5, 10.0)]]
    assert (0, 0) in running_lines(foot, 10.0)
    assert is_page_number("2-19") and is_page_number("v") and not is_page_number("Airway")
    assert norm_key("2-19") == norm_key("3-4") == "#-#"

    # list markers
    assert parse_marker("■ Administer lifesaving") == ("bullet", "■", "Administer lifesaving")
    assert parse_marker("• Return fire")[0] == "bullet"
    assert parse_marker("- dash item")[0] == "bullet"
    assert parse_marker("(a) If signs") == ("paren", "(a)", "If signs")
    assert parse_marker("(1)Tear open")[0] == "paren"
    assert parse_marker("a. CHECK for") == ("letter", "a.", "CHECK for")
    assert parse_marker("1. Wash hands") == ("num", "1.", "Wash hands")
    assert parse_marker("2-8. Mouth-to-Nose") is None
    assert parse_marker("e.g. salt") is None
    assert parse_marker("Plain sentence") is None
    assert parse_marker("-5 degrees") is None

    # heading numbering
    assert numbered_heading("2-8. Mouth-to-Nose Method")
    assert numbered_heading("2-14. Breathing process", bold=True)
    assert not numbered_heading("2-1. Evaluation of a casualty is necessary to identify and treat all life.")
    assert not numbered_heading("2-2. Performing care under fire—")
    assert not numbered_heading("2-3. you must check the airway first")
    assert numbered_heading("2-12. Opening the Obstructed Airway\u2014Casualty Lying Down or Unre-", bold=True)
    assert not numbered_heading("2-12. Opening the Obstructed Airway Casualty Lying Down or Unre-")
    assert not numbered_heading("Mouth-to-Nose Method")

    # callouts and captions
    assert callout_leader("WARNING") == ("WARNING", "")
    assert callout_leader("NOTE:") == ("NOTE", "")
    assert callout_leader("Note. In combat, bleeding kills.") == ("NOTE", "In combat, bleeding kills.")
    assert callout_leader("CAUTION: Do not remove it.") == ("CAUTION", "Do not remove it.")
    assert callout_leader("Note that this is prose") is None
    assert callout_leader("Warning signs include") is None
    assert parse_caption("Figure 2-9.  Placement of fingers.")[0] == "2-9"
    assert parse_caption("Fig. A-1. Kit")[0] == "A-1"
    assert parse_caption("Figure 2-1 shows how") is None
    assert parse_caption("See Figure 2-1.") is None

    # figure clustering: fragments of one drawing merge, a far rule stays apart
    rects = [(10, 10, 50, 50), (52, 12, 90, 60), (60, 200, 90, 240), (500, 10, 520, 12)]
    cl = cluster_rects(rects, 5)
    assert len(cl) == 3 and cl[0][0] == (10, 10, 90, 60)

    # page skipping and inline markup
    assert page_skip_reason(["Remove Old Pages", "Insert New Pages"], 3) == "change or distribution notice"
    assert page_skip_reason(["CONTENTS"] + ["Chapter %d Title 1-1" % i for i in range(12)], 4) == "table of contents"
    assert page_skip_reason(["Ordinary text " * 12] * 20, 40) is None
    assert render_segs([("a ", False, False), ("bold", True, False), (" b*c", False, False)]) == "a **bold** b\\*c"
    assert render_segs([("x", True, False), (" ", False, False), ("y", True, False)]) == "**x y**"
    assert parse_pages("3-5", 10) == (2, 4)
    # figures: a caption claims the graphics above it, never the text above those
    def ln(y0, y1, text, italic=False, x0=50, x1=300):
        return Ln((x0, y0, x1, y1), 10.0, [(text, False, italic)])

    text = ln(50, 62, "A long paragraph line that ends before the picture starts here.", x1=400)
    cap = ln(210, 222, "Figure 1-1.  Test caption.", italic=True, x0=100, x1=250)
    label = ln(120, 130, "A", x0=150, x1=156)
    figs, seen, lost = find_figures(1, [text, label, cap], [(100, 80, 300, 200)], ["img"], 10.0, False, 400, 400)
    assert seen == 1 and lost == 0 and len(figs) == 1
    f = figs[0]
    assert f["id"] == "1-1" and f["caption"] == "Figure 1-1. Test caption."
    assert f["box"][1] >= 62 and f["box"][3] <= 210 and [l.text for l in f["labels"]] == ["A"]
    figs, seen, lost = find_figures(1, [text], [(100, 80, 300, 200)], ["img"], 10.0, False, 400, 400)
    assert len(figs) == 1 and figs[0]["id"] is None and seen == 0
    run_on = ln(300, 312, "Figure 4-25.  Direct all bandaging support to the top of the head", x0=42, x1=398)
    figs, seen, lost = find_figures(1, [run_on], [(100, 80, 300, 200)], ["img"], 10.0, False, 400, 400)
    assert seen == 0
    print("self-test ok")


if __name__ == "__main__":
    sys.exit(main())
