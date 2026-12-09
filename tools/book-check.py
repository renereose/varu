#!/usr/bin/env python3
"""Check a translated Varu book: spelling per language and the fixed terms.

    book-check.py books/tc-4-02-1/et.md [more files...] [--lang et] [--en books/tc-4-02-1/en.md]

The language comes from the file's front matter, the English source is en.md in
the same folder. Only reports; the exit code is 1 only if a file cannot be read.
Spelling needs the libraries and dictionaries from the setup in book-translate.py
(run this with ~/.cache/varu/translate/venv/bin/python); without them that part is
skipped with one line. The terms come from books/terms.toml (see there).
"""
import argparse
import re
import sys
import tomllib
from collections import Counter
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO))
from builder.bookmd import BookError, text_blocks  # noqa: E402

HOME = Path.home() / ".cache" / "varu" / "translate"
WORD = re.compile(r"[^\W\d_]+(?:['’-][^\W\d_]+)*")  # Finnish "riu'un" is one word
SHOWN = 40


def read(path):
    return Path(path).read_text(encoding="utf-8")


def front_lang(text):
    m = re.match(r"\+\+\+\n(.*?)\n\+\+\+", text, re.S)
    found = m and re.search(r'^lang\s*=\s*"([^"]+)"', m.group(1), re.M)
    return found.group(1) if found else None


def blocks(text, where):
    """Like text_blocks, but sample files without front matter work too (line numbers kept)."""
    if text.startswith("+++"):
        return text_blocks(text, where)
    fake = '+++\nlang = "xx"\n+++\n'
    return [(n - 3, b) for n, b in text_blocks(fake + text, where)]


def words(text, english):
    """Candidate words of a translation: names, abbreviations and the like are left out."""
    text = re.sub(r"\A\+\+\+.*?\n\+\+\+", "", text, flags=re.S)
    text = re.sub(r"\]\([^)]*\)", "]", text)
    text = re.sub(r"\{[#.][^}]*\}", "", text)
    text = re.sub(r"(?<=\S):[^\W\d_]+", "", text)  # Finnish case endings: "IFAK:sta", "°F:sta"
    text = re.sub(r"[^\W\d_]+-(?=\s)", "", text)  # shared halves: "ylä- ja alaraajat", "nimetis- ja keskmine"
    known = {w.lower() for w in re.findall(r"[^\W\d_]+", english)}
    out = []
    for w in WORD.findall(text):
        parts = re.split(r"['’-]", w)
        # English kept as is ("first-aid", "soldier’s") and abbreviations with an ending ("IFAK-is")
        if all(p.lower() in known for p in parts) or w.isupper() or ("-" in w and parts[0].isupper()):
            continue
        out.append(w.lower())
    return out


def speller(lang):
    """A function that returns the unknown words of a list, or None if the libraries are missing."""
    try:
        if lang == "et":
            from estnltk.vabamorf.morf import Vabamorf
            vm = Vabamorf.instance()

            def unknown(ws):
                bad = []
                for i in range(0, len(ws), 2000):
                    bad += [r["text"] for r in vm.spellcheck(ws[i:i + 2000], suggestions=False) if not r["spelling"]]
                return set(bad)
        elif lang in ("lv", "lt"):
            from spylls.hunspell import Dictionary
            d = Dictionary.from_files(str(HOME / "dict" / lang / f"{lang}_{lang.upper()}"))

            def unknown(ws):
                return {w for w in ws if not (d.lookup(w) or all(d.lookup(p) for p in w.split("-")))}
        else:
            from libvoikko import Voikko
            try:
                v = Voikko("fi")
            except Exception:
                v = Voikko("fi", path="/opt/homebrew/opt/libvoikko/lib/voikko")

            def unknown(ws):
                return {w for w in ws if not v.spell(w)}
        return unknown
    except Exception as err:  # a missing library or dictionary must never stop a run
        print(f"  spelling: skipped, spell checker for {lang} not available ({type(err).__name__}: {err})")
        return None


def spelling(text, english, lang):
    unknown = speller(lang)
    if unknown is None:
        return
    ws = words(text, english)
    if not ws:
        print("  spelling: no words")
        return
    bad = unknown(sorted(set(ws)))
    count = Counter(w for w in ws if w in bad)
    total = sum(count.values())
    print(f"  spelling: {total} of {len(ws)} words unknown ({1000 * total / len(ws):.1f} per 1000), {len(count)} distinct")
    if count:
        print("    " + ", ".join(f"{w}×{n}" if n > 1 else w for w, n in count.most_common(SHOWN)))


def term_misses(english, translation, lang, terms, where="", english_where=""):
    """(checked, misses): a miss is (line in the translation, term name, first accepted form)."""
    en_blocks = blocks(english, english_where)
    tr_blocks = blocks(translation, where)
    if len(en_blocks) != len(tr_blocks):
        raise BookError(f"{where}: {len(tr_blocks)} blocks, the English has {len(en_blocks)}")
    rules = [(name, re.compile(t["en"], re.I), [f.lower() for f in t[lang]])
             for name, t in terms.items() if "en" in t and t.get(lang)]
    checked, misses = 0, []
    for (_, en), (line, tr) in zip(en_blocks, tr_blocks):
        low = tr.lower()
        for name, pattern, forms in rules:
            if pattern.search(en):
                checked += 1
                if not any(f in low for f in forms):
                    misses.append((line, name, forms[0]))
    return checked, misses


def terms_part(english, translation, lang, path, en_path):
    terms_file = REPO / "books" / "terms.toml"
    if not terms_file.exists():
        print("  terms: no term list")
        return
    if english is None:
        print("  terms: skipped, no English source")
        return
    terms = tomllib.loads(read(terms_file))
    try:
        checked, misses = term_misses(english, translation, lang, terms, path, en_path)
    except BookError as err:
        print(f"  terms: skipped, {err}")
        return
    print(f"  terms: {checked} checked, {len(misses)} missing")
    for line, name, form in misses[:SHOWN]:
        print(f"    line {line}  {name}: {form}")
    if len(misses) > SHOWN:
        print(f"    ... {len(misses) - SHOWN} more")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("files", nargs="+")
    ap.add_argument("--lang", choices=["et", "lv", "lt", "fi"])
    ap.add_argument("--en", help="English source (default: en.md next to the file)")
    a = ap.parse_args()
    status = 0
    for path in a.files:
        print(path)
        try:
            text = read(path)
        except OSError as err:
            print(f"  cannot read: {err}")
            status = 1
            continue
        lang = a.lang or front_lang(text)
        if lang not in ("et", "lv", "lt", "fi"):
            print("  cannot tell the language, give --lang")
            continue
        en_path = a.en or str(Path(path).with_name("en.md"))
        try:
            english = read(en_path)
        except OSError:
            english = None
            print(f"  no English source at {en_path}")
        spelling(text, english or "", lang)
        terms_part(english, text, lang, path, en_path)
    return status


if __name__ == "__main__":
    sys.exit(main())
