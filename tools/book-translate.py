#!/usr/bin/env python3
"""Translate a Varu book (books/<id>/en.md) into another language, offline.

    book-translate.py books/tc-4-02-1/en.md --lang et --engine firefox|opus --out books/tc-4-02-1/et.md
    book-translate.py sample.md --lang lv --engine opus --out out.md --sample

Runs once per book at import time on the release Mac, never on a user's device.
Everything lives under ~/.cache/varu/translate/ (override with VARU_TRANSLATE_HOME).
Use the venv's python for --engine opus: ~/.cache/varu/translate/venv/bin/python

The file is translated block by block (blocks are separated by blank lines).
The Markdown is kept exactly; only the words are translated:
  headings   "# 6. Bleeding": the marker and number stay
  paragraphs a leading paragraph number such as "1-2." stays
  lists      markers and indents stay, item text is translated
  tables     pipes and the separator row stay, cell text is translated
  callouts   "> **WARNING**" / "**CAUTION**" / "**NOTE**" stay English
  figures    "![caption](fig:id)": only the caption
  links      "[text](target)": only the text
  inline     **bold**, *italic* and links are carried through the engine as
             tags (firefox: its HTML mode; opus: numbered <1>..</1> tags). If an
             engine loses a tag the sentence is translated again without markup
             and a warning is printed.
Every number of a block must come back (decimal comma accepted). A block whose
numbers differ is translated again with the numbers masked; if it still differs
a warning is printed. Machine translations get "machine = true" in the new front
matter (not written with --sample, where the <!-- comment --> lines are kept).

Setup (macOS arm64, Homebrew and cmake installed; about 1.7 GB):

  T=~/.cache/varu/translate; mkdir -p $T; cd $T
  python3.12 -m venv venv     # any Python 3.9-3.13 with ctranslate2 wheels
  ./venv/bin/pip install ctranslate2 sentencepiece huggingface_hub

  # Engine "opus": OPUS-MT tc-big (University of Helsinki), converted for CTranslate2.
  # Conversion needs PyTorch once; it goes in a separate venv (about 1 GB).
  python3.12 -m venv conv
  ./conv/bin/pip install torch transformers sentencepiece safetensors ctranslate2
  for l in et fi lv lt; do
    ./venv/bin/python -c "from huggingface_hub import snapshot_download as d; d('Helsinki-NLP/opus-mt-tc-big-en-$l', local_dir='hf/en-$l', allow_patterns=['*.safetensors','*.json','*.spm'])"
    ./conv/bin/ct2-transformers-converter --model hf/en-$l --output_dir ct2/en-$l --quantization int8
    cp hf/en-$l/source.spm hf/en-$l/target.spm ct2/en-$l/
  done
  # models: https://huggingface.co/Helsinki-NLP/opus-mt-tc-big-en-{et,fi,lv,lt}  (about 230 MB each)

  # Engine "firefox": Bergamot (browsermt/bergamot-translator) command line, built from source.
  git clone --depth 1 --recursive --shallow-submodules https://github.com/browsermt/bergamot-translator src
  # Apple's command line tools put the C++ headers in the SDK; a plain compile cannot find <cmath>:
  export CPLUS_INCLUDE_PATH=/Library/Developer/CommandLineTools/SDKs/MacOSX.sdk/usr/include/c++/v1
  export CMAKE_POLICY_VERSION_MINIMUM=3.5
  # Four small source patches were needed with this toolchain (clang 21):
  #  1. 3rd_party/marian-dev/src/3rd_party/onnxjs/deps/eigen/CMakeLists.txt: comment out the
  #     line  ei_add_cxx_compiler_flag("-std=c++03")
  #  2. same eigen tree, Eigen/src/Core/util/Constants.h: put "#undef SSE" and "#undef FMA" on
  #     the lines before "namespace Architecture" (marian defines SSE for ARM)
  #  3. 3rd_party/marian-dev/src/3rd_party/sentencepiece/src/trainer_interface.cc: change
  #     "constexpr unicode_script::ScriptType kAnyType" to "const ..."
  #  4. app/bergamot.cpp: add "#include <cstdlib>" and, after "ResponseOptions responseOptions;",
  #     the line  responseOptions.HTML = getenv("BERGAMOT_HTML") != nullptr;
  mkdir src/build && cd src/build
  cmake .. -DCMAKE_BUILD_TYPE=Release -DUSE_WASM_COMPATIBLE_SOURCE=ON -DCOMPILE_UNIT_TESTS=OFF
  make -j8 bergamot            # the binary is src/build/app/bergamot (ARM uses ruy int8)
  # Models: Mozilla's Firefox Translations, from Remote Settings (collection "translations-models";
  # records with fromLang "en"; files model.en<xx>.intgemm.alphas.bin, lex.50.50.en<xx>.s2t.bin,
  # vocab.en<xx>.spm; versions used: et 2.0, fi 2.0, lv 2.1, lt 2.1):
  #   https://firefox.settings.services.mozilla.com/v1/buckets/main/collections/translations-models/records
  #   files at https://firefox-settings-attachments.cdn.mozilla.net/<attachment.location>
  # Put each language in ff/en-<xx>/ together with a config.yml (browsermt style: models, vocabs,
  # shortlist [lex, false], beam-size 1, normalize 1.0, max-length-break 128, mini-batch-words 1024,
  # workspace 128, max-length-factor 2.0, skip-cost true, cpu-threads 0,
  # gemm-precision int8shiftAlphaAll, alignment soft).

  # Quality check (tools/book-check.py, run at the end of every translation): spell checkers
  # in the same venv, about 130 MB for estnltk plus 5 MB for the others, dictionaries 3 MB.
  ./venv/bin/pip install estnltk spylls libvoikko
  # et: Vabamorf (in estnltk; LGPL-2.1 and GPL-2 for estnltk itself)
  # fi: Voikko; the Homebrew bottle carries the voikko-fi dictionary (libvoikko GPL-2+, dictionary GPL-2+)
  brew install libvoikko
  # lv, lt: Hunspell dictionaries from github.com/LibreOffice/dictionaries, read by the pure
  # Python spylls (MPL-2.0). lv_LV is LGPL-2.1, lt_LT is BSD-style (see its COPYING).
  B=https://raw.githubusercontent.com/LibreOffice/dictionaries/master
  mkdir -p dict/lv dict/lt
  curl -fL $B/lv_LV/lv_LV.aff -o dict/lv/lv_LV.aff; curl -fL $B/lv_LV/lv_LV.dic -o dict/lv/lv_LV.dic
  curl -fL $B/lt_LT/lt.aff -o dict/lt/lt_LT.aff; curl -fL $B/lt_LT/lt.dic -o dict/lt/lt_LT.dic
  curl -fL $B/lt_LT/COPYING -o dict/lt/COPYING
"""
import argparse
import html
import os
import re
import subprocess
import sys
import time
import unicodedata

HOME = os.environ.get("VARU_TRANSLATE_HOME", os.path.expanduser("~/.cache/varu/translate"))
BERGAMOT = os.path.join(HOME, "src/build/app/bergamot")


def warn(msg):
    print("warning: " + msg, file=sys.stderr)


# ---------------------------------------------------------------- numbers

def numbers(text, english):
    if english:
        text = re.sub(r"(?<=\d),(?=\d{3}\b)", "", text)
    else:
        text = re.sub(r"(?<=\d)[   ](?=\d{3}\b)", "", text)
    return sorted(re.findall(r"\d+", text))


NUM = re.compile(r"\d+(?:[.,]\d+)*")


# ---------------------------------------------------------------- inline markup

INLINE = re.compile(
    r"\[(?P<ltext>[^\]]*)\]\((?P<target>[^)\s]*)\)"
    r"|\*\*(?P<bold>.+?)\*\*"
    r"|(?<![*\w])\*(?!\s)(?P<ital>[^*]+?)(?<!\s)\*(?![*\w])"
)


def plain(s):
    """Strip inline markup, keeping the text."""
    return INLINE.sub(lambda m: m.group("ltext") or m.group("bold") or m.group("ital"), s)


class Firefox:
    """Bergamot command line in its HTML mode; markup rides along as <b> <i> <a>."""
    name = "firefox"

    def __init__(self, lang):
        self.config = os.path.join(HOME, "ff", "en-" + lang, "config.yml")
        if not os.path.exists(BERGAMOT) or not os.path.exists(self.config):
            sys.exit("bergamot or its model is missing; see the setup in the docstring")

    def encode(self, seg, mask=False):
        marks = []
        s = html.escape(seg, quote=False)

        def sub(m):
            if m.group("target") is not None:
                return '<a href="%s">%s</a>' % (m.group("target"), m.group("ltext"))
            if m.group("bold") is not None:
                return "<b>%s</b>" % m.group("bold")
            return "<i>%s</i>" % m.group("ital")
        s = INLINE.sub(sub, s)
        if mask:
            s = NUM.sub(lambda m: marks.append(m.group(0)) or "<u>%s</u>" % m.group(0), s)
        return s, marks

    def decode(self, out, marks):
        if marks:
            found = re.findall(r"<u>(.*?)</u>", out)
            if len(found) != len(marks):
                return None
            it = iter(marks)
            out = re.sub(r"<u>.*?</u>", lambda m: next(it), out)
        out = re.sub(r'<a href="([^"]*)">(.*?)</a>', r"[\2](\1)", out)
        out = re.sub(r"<b>(.*?)</b>", r"**\1**", out)
        out = re.sub(r"<i>(.*?)</i>", r"*\1*", out)
        if re.search(r"</?(a|b|i|u)\b", out):
            return None
        return html.unescape(out)

    def run(self, lines, alt=False):
        """lines: encoded segments, no newlines. Returns the translated lines."""
        if not lines:
            return []
        env = dict(os.environ, BERGAMOT_HTML="1")
        config = self.config
        if alt:  # a wider beam gives other wording when the first try lost a number
            config = self.config.replace("config.yml", "config-beam4.yml")
            with open(self.config) as f, open(config, "w") as g:
                g.write(f.read().replace("beam-size: 1", "beam-size: 4"))
        cmd = [BERGAMOT, "--model-config-paths", config]
        r = subprocess.run(cmd, input="\n".join(lines), capture_output=True, text=True, env=env)
        out = r.stdout.rstrip("\n").split("\n")
        if r.returncode == 0 and len(out) == len(lines):
            return out
        warn("bergamot line count differs; translating line by line")
        res = []
        for line in lines:
            r = subprocess.run(cmd, input=line, capture_output=True, text=True, env=env)
            res.append(r.stdout.strip("\n").replace("\n", " "))
        return res

    def translate(self, segs, mask=False, alt=False):
        enc = [self.encode(s, mask) for s in segs]
        outs = self.run([e[0] for e in enc], alt)
        return [self.decode(o, e[1]) for o, e in zip(outs, enc)]


class Opus:
    """OPUS-MT tc-big with CTranslate2; markup rides along as numbered <1>..</1> tags."""
    name = "opus"

    def __init__(self, lang):
        try:
            import ctranslate2
            import sentencepiece
        except ImportError:
            sys.exit("run this with the venv's python (see the setup in the docstring)")
        d = os.path.join(HOME, "ct2", "en-" + lang)
        if not os.path.isdir(d):
            sys.exit("model %s is missing; see the setup in the docstring" % d)
        self.sp = sentencepiece.SentencePieceProcessor(os.path.join(d, "source.spm"))
        self.tp = sentencepiece.SentencePieceProcessor(os.path.join(d, "target.spm"))
        self.tr = ctranslate2.Translator(d, device="cpu", compute_type="int8", intra_threads=8)

    def encode(self, seg, mask=False):
        """Returns (sentences, table). table[n] = ("link", target) / ("bold",) / ("ital",) / ("num", text)."""
        table = {}

        def sub(m):
            n = len(table) + 1
            if m.group("target") is not None:
                table[n] = ("link", m.group("target"))
                inner = m.group("ltext")
            elif m.group("bold") is not None:
                table[n] = ("bold",)
                inner = m.group("bold")
            else:
                table[n] = ("ital",)
                inner = m.group("ital")
            return "<%d>%s</%d>" % (n, plain(inner), n)
        s = INLINE.sub(sub, seg)
        if mask:
            def num(m):
                n = len(table) + 1
                table[n] = ("num", m.group(0))
                return "<%d>%s</%d>" % (n, m.group(0), n)
            s = NUM.sub(num, s)
        return self.split(s), table

    @staticmethod
    def split(s):
        parts, start, depth = [], 0, 0
        for m in re.finditer(r"<(/?)\d+>|(?<=[.!?])\s+(?=[A-Z“\"(\[<])", s):
            if m.group(0).startswith("<"):
                depth += -1 if m.group(1) else 1
            elif depth == 0 and not re.search(r"\b[A-Z]\.$", s[:m.start()]):
                parts.append(s[start:m.start()])
                start = m.end()
        parts.append(s[start:])
        return [p for p in parts if p.strip()]

    def decode(self, sents, table):
        out = " ".join(sents)
        for n, t in table.items():
            m = re.search(r"<%d>\s*(.*?)\s*(?:</%d>|<%d>)" % (n, n, n), out)
            if not m:
                return None
            inner = t[1] if t[0] == "num" else m.group(1)
            rep = {"link": "[%s](%s)" % (inner, t[1] if t[0] == "link" else ""),
                   "bold": "**%s**" % inner, "ital": "*%s*" % inner, "num": inner}[t[0]]
            out = out[:m.start()] + rep + out[m.end():]
        if re.search(r"</?\d+>", out):
            return None
        return out

    def run(self, sents, alt=False):
        if not sents:
            return []
        toks = [self.sp.encode(s, out_type=str) + ["</s>"] for s in sents]
        res = self.tr.translate_batch(toks, beam_size=8 if alt else 4, max_batch_size=1024,
                                      batch_type="tokens", max_decoding_length=512,
                                      repetition_penalty=1.0 if alt else 1.1)
        return [self.tp.decode(r.hypotheses[0]) for r in res]

    def translate(self, segs, mask=False, alt=False):
        enc = [self.encode(s, mask) for s in segs]
        flat = [x for sents, _ in enc for x in sents]
        outs = iter(self.run(flat, alt))
        res = [self.decode([next(outs) for _ in sents], table) for sents, table in enc]
        return [r if r is None else self.repair(s, r) for s, r in zip(segs, res)]

    @staticmethod
    def repair(seg, out):
        """The target vocabulary lacks some marks (dashes, degree sign, curly quotes); the
        model writes an unknown-character mark instead. Guess the mark from its place."""
        if "\u2047" not in out:
            return out

        def put(m):
            before, after = out[:m.start()], out[m.end():]
            if re.search(r"\d$", before) and re.match(r"\d", after):
                return "-" if re.search(r"\d-\d", seg) else "\u2013"
            if "\u00b0" in seg and re.search(r"\d$", before):
                return "\u00b0" + ("" if re.match(r"[CF]\b", after) or not m.group(0).endswith(" ") else " ")
            if "\u201c" in seg and re.match(r"\w", after) and re.search(r"(^|[\s(])$", before):
                return "\u201c"
            if "\u2014" in seg or "\u2013" in seg:
                return ("\u2014" if "\u2014" in seg else "\u2013") + (" " if m.group(0).endswith(" ") else "")
            return m.group(0)
        return re.sub(r"\s*\u2047\s*", put, out)


# ---------------------------------------------------------------- the Markdown

HEAD = re.compile(r"(#+ ?(?:(?:\d+|[A-Z])\. ?)?)(.*)", re.S)
LIST = re.compile(r"(\s*(?:[-*]|\d+\.)\s+)(.*)")
PARA = re.compile(r"(\d+-\d+\.\s+)(.*)", re.S)
CALL = re.compile(r">\s*(\*\*(?:WARNING|CAUTION|NOTE)\*\*\s*)?(.*)")
FIG = re.compile(r"!\[(.*)\]\((fig:[^)]*)\)\s*$")


URL = re.compile(r"(\[https?://[^\]]*\]\([^)]*\))")


def keep_urls(items):
    """A link whose text is an address is kept as it is; the words around it are translated."""
    out = []
    for kept, seg in items:
        if not seg.strip():
            out.append((kept + seg, ""))
            continue
        for k, piece in enumerate(URL.split(seg)):
            if k % 2:
                out.append((kept + piece, ""))
                kept = ""
            elif piece.strip():
                lead = piece[:len(piece) - len(piece.lstrip())]
                out.append((kept + lead, piece.strip()))
                kept = piece[len(piece.rstrip()):]
        if kept:
            out.append((kept, ""))
    return out


def parts(block):
    """Split a block into a list of (kept text, segment to translate); a segment of "" is kept as is."""
    lines = block.split("\n")
    first = lines[0]
    out = []
    if first.startswith("#"):
        m = HEAD.fullmatch(first)
        return [(m.group(1), m.group(2))]
    if first.startswith("!["):
        m = FIG.match(first)
        if m:
            return [("![", m.group(1)), ("](%s)" % m.group(2), "")]
    if first.startswith("|"):
        for i, line in enumerate(lines):
            if re.fullmatch(r"[|\s:-]+", line):
                out.append((line, ""))
                out.append(("\n", ""))
                continue
            cells = line.split("|")
            for j, c in enumerate(cells):
                if j in (0, len(cells) - 1) and not c.strip():
                    out.append((c + ("|" if j == 0 else ""), ""))
                    continue
                lead = c[:len(c) - len(c.lstrip())]
                tail = c[len(c.rstrip()):] if c.strip() else ""
                out.append((lead, c.strip()))
                out.append((tail + ("|" if j < len(cells) - 1 else ""), ""))
            out.append(("\n", ""))
        out.pop()
        return out
    for i, line in enumerate(lines):
        if first.startswith(">"):
            m = CALL.fullmatch(line)
            out.append((("> " + (m.group(1) or "")) if m.group(1) is not None else "> ", m.group(2)))
        elif LIST.match(first):
            m = LIST.fullmatch(line)
            out.append((m.group(1), m.group(2)) if m else ("", line))
        elif i == 0 and PARA.match(line):
            m = PARA.fullmatch(line)
            out.append((m.group(1), m.group(2)))
        else:
            out.append(("", line))
        out.append(("\n", ""))
    out.pop()
    return out


def fallback(eng, seg, text, block):
    """The engine lost a tag: translate without markup, then put the links back.

    A link's text is translated on its own and looked for in the result; if it
    is not found the link goes on the link's number, and failing that at the
    end of the segment. Bold and italic are dropped."""
    out = eng.translate([plain(text)])[0]
    if out is None:
        out = plain(seg)
    links = [(m.group("ltext"), m.group("target")) for m in INLINE.finditer(seg) if m.group("target") is not None]
    for ltext, target in links:
        t = eng.translate([plain(ltext)])[0] or ltext
        t = t.rstrip(".")
        m = re.search(re.escape(t), out, re.I)
        if m:
            out = out[:m.start()] + "[%s](%s)" % (m.group(0), target) + out[m.end():]
            continue
        d = re.search(r"\d+", ltext)
        m = d and re.search(r"(?<![\d\[])%s(?![\d\]])" % d.group(0), out)
        if m:
            out = out[:m.start()] + "[%s](%s)" % (m.group(0), target) + out[m.end():]
        else:
            out = out.rstrip() + " [%s](%s)" % (t, target)
            warn("block %d: link %s added at the end of the sentence" % (block, target))
    if INLINE.search(seg) and not links:
        warn("block %d: bold or italic dropped" % block)
    return out


def good(seg, out):
    """The numbers came back and the engine did not write an unknown-character mark."""
    return numbers(seg, True) == numbers(out, False) and "\u2047" not in out


def unfold(seg, out):
    """The engines' tokenizers write a vulgar fraction as digits (1/2); put the character back."""
    for ch in set(seg):
        full = unicodedata.normalize("NFKC", ch)
        if full != ch and re.search(r"\d", full):
            out = out.replace(full, ch)
    return out


def cased(seg):
    """An all-capitals segment is translated in lower case and put back in capitals."""
    letters = re.sub(r"[^A-Za-z]", "", seg)
    return len(letters) > 3 and letters.isupper() and " " in seg


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("src")
    ap.add_argument("--lang", required=True, choices=["et", "lv", "lt", "fi"])
    ap.add_argument("--engine", required=True, choices=["firefox", "opus"])
    ap.add_argument("--out", required=True)
    ap.add_argument("--sample", action="store_true", help="comment lines kept, no front matter")
    a = ap.parse_args()
    t0 = time.time()

    text = open(a.src, encoding="utf-8").read()
    if text.startswith("+++"):
        text = text.split("+++", 2)[2]
    chunks = [c.strip("\n") for c in re.split(r"\n[ \t]*\n", text) if c.strip()]
    eng = (Firefox if a.engine == "firefox" else Opus)(a.lang)

    notes = []  # comment lines in front of a block (sample files), kept as they are
    for k, c in enumerate(chunks):
        lines = c.split("\n")
        n = 0
        while n < len(lines) and lines[n].startswith("<!--"):
            n += 1
        notes.append("\n".join(lines[:n]))
        chunks[k] = "\n".join(lines[n:])

    plan = []  # per chunk: None (kept) or list of (kept, segment index or None)
    segs = []
    for c in chunks:
        if not c:
            plan.append(None)
            continue
        items = []
        for kept, seg in keep_urls(parts(c)):
            if seg.strip():
                items.append((kept, len(segs)))
                segs.append(seg)
            else:
                items.append((kept, None))
        plan.append(items)

    src = [s.lower() if cased(s) else s for s in segs]
    res = eng.translate(src)
    res = [r if r is None else unfold(s, r) for s, r in zip(segs, res)]
    res = [r.upper() if (r is not None and cased(s)) else r for r, s in zip(res, segs)]

    def assemble(items, res):
        return "".join(kept + ("" if i is None else res[i]) for kept, i in items)

    # redo what lost markup or numbers
    bad = 0
    for ci, (c, items) in enumerate(zip(chunks, plan)):
        if items is None:
            continue
        idx = [i for _, i in items if i is not None]
        for i in [i for i in idx if res[i] is None]:
            res[i] = fallback(eng, segs[i], src[i], ci + 1)
        for mask, alt in ((False, True), (True, True), (True, False)):
            redo = [i for i in idx if not good(segs[i], res[i])]
            if not redo:
                break
            for i, r in zip(redo, eng.translate([src[i] for i in redo], mask, alt)):
                r = r if r is None else unfold(segs[i], r)
                if r is not None and good(segs[i], r):
                    res[i] = r
        if not all(good(segs[i], res[i]) for i in idx):
            bad += 1
            warn("block %d: numbers still differ: %s" % (ci + 1, c[:60].replace("\n", " ")))

    body = "\n\n".join((n + "\n" if n and c else n) + (c if items is None else assemble(items, res))
                        for n, c, items in zip(notes, chunks, plan))
    head = "" if a.sample else '+++\nlang = "%s"\nmachine = true\n+++\n\n' % a.lang
    with open(a.out, "w", encoding="utf-8") as f:
        f.write(head + body + "\n")
    print("%s/%s: %d blocks, %d segments, %.1f s, %d with numbers differing"
          % (a.engine, a.lang, len(chunks), len(segs), time.time() - t0, bad), file=sys.stderr)
    if not a.sample:
        check = os.path.join(os.path.dirname(os.path.abspath(__file__)), "book-check.py")
        subprocess.run([sys.executable, check, a.out, "--lang", a.lang,
                        "--en", a.src], check=False)  # only reports, never fails the run


if __name__ == "__main__":
    main()
