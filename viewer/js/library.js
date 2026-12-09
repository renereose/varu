// The library page: search across the books on the drive, titles first,
// then articles containing the words (launcher /api/library), with a filter
// for one book. /library/<book>/ is the same page with that book chosen.
// While the search box is empty it shows hand-picked survival and DIY
// articles by topic (topics.json), and lists matching ones first among the
// results. A drive without books shows how to add them instead.

import { applyStrings, bookDescription, bookTitle, currentLanguage, formatBytes, loadManifest, plural, siteUrl, t } from "./common.js";
import { icon } from "./icons.js";
import { initShell } from "./shell.js";

// The drive's root as an address: "/" on a drive, but under app/ (or live/<region>/)
// in the web app. The launcher's addresses start at the root, so they go through at().
const ROOT = new URL("../", import.meta.url).pathname;
const at = (path) => ROOT + path.slice(1);

const [manifest, listed, topics] = await Promise.all([
  loadManifest(),
  fetch(at("/api/library")).then((res) => (res.ok ? res.json() : [])).catch(() => []),
  fetch(at("/topics.json")).then((res) => (res.ok ? res.json() : {})).catch(() => ({})),
]);
const lang = currentLanguage(manifest);
const books = listed.map((b) => ({ ...b, title: bookTitle(lang, b), description: bookDescription(lang, b) }));
applyStrings(lang);
await initShell(manifest, lang);
document.title = t(lang, "library");

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const titleOf = Object.fromEntries(books.map((b) => [b.id, b.title]));
const bookPath = (id) => at(`/library/${id ? `${encodeURIComponent(id)}/` : ""}`);
let filter = books.find((b) => b.id === decodeURIComponent(location.pathname.slice(ROOT.length).split("/")[1] ?? ""))?.id ?? "";

// "Vikipeedia" and the medical book have their own icons; any other book a plain one.
const kindOf = (id) => (/mdwiki|wikimed|medicine/i.test(id) ? "wikimed" : /^wikipedia_/i.test(id) ? "vikipeedia" : "");
const GLYPH = { vikipeedia: "book", wikimed: "heart-pulse" };
const medical = books.find((b) => kindOf(b.id) === "wikimed");

const none = books.length === 0;
$("none").hidden = !none;
for (const node of document.querySelectorAll(".lib-main, .lib-side, #search, #book-chips, .lib-medical")) node.hidden = none;
if (none) {
  document.body.classList.add("lib-empty");
  // The nav hides Library on a drive without one; this page is it.
  for (const link of document.querySelectorAll('[data-needs="library"]')) link.hidden = false;
  showNone();
}

// ---------- On this device ----------

const total = books.reduce((sum, b) => sum + (b.size ?? 0), 0);
$("books-box").hidden = none;
$("books").replaceChildren(...books.map((b) => {
  const kind = kindOf(b.id);
  const mark = el("span", { className: "il-icon" }, icon(GLYPH[kind] ?? "book-open"));
  mark.dataset.kind = kind;
  return el("li", {}, el("a", { className: "il-row", href: b.home ? at(b.home) : bookPath(b.id) }, mark,
    el("div", { className: "il-body" },
      el("span", { className: "il-text" }, el("strong", { textContent: b.title }),
        ...(b.description ? [el("span", { textContent: b.description })] : [])),
      ...(b.size ? [el("span", { className: "il-value", textContent: formatBytes(b.size) })] : []))));
}));
$("books-total").hidden = !total;
$("books-total").textContent = t(lang, "libTotal").replace("{size}", formatBytes(total));

// ---------- The book filter: a segmented control ----------

const chips = $("book-chips");
const choices = [["", t(lang, "allBooks")], ...books.map((b) => [b.id, b.title])];
chips.replaceChildren(...choices.map(([id, title]) => {
  const chip = el("button", { type: "button", className: "scope-btn", textContent: title });
  chip.dataset.book = id;
  chip.addEventListener("click", () => choose(id));
  return chip;
}));
chips.hidden = books.length < 2;
function showFilter() {
  for (const chip of chips.children) {
    chip.setAttribute("aria-pressed", String(chip.dataset.book === filter));
  }
}
function choose(id) {
  filter = id;
  showFilter();
  search();
  watchPreparing();
}
showFilter();

// ---------- Survival and DIY ----------

// topics.json names a book without its edition month, so a newer edition
// keeps the links. Articles of books not on this drive are left out.
const edition = (id) => id.replace(/_\d{4}-\d{2}$/, "");
const topicName = (topic) => topic[lang] ?? topic.en;
const picks = (topics.topics ?? []).flatMap((topic) => topic.articles.map((a) => ({
  ...a, topic, in: books.find((b) => edition(b.id) === a.book),
}))).filter((a) => a.in);
// The handbooks shelf holds one folder per language; open the reader's when the shelf has it.
const ISO3 = { en: "eng", et: "est", lv: "lav", lt: "lit", fi: "fin" };
const inShelfLanguage = (a) => a.book === "varu-books" && lang !== "en" && (a.in.language ?? "").split(",").includes(ISO3[lang]);
const pathOf = (a) => (inShelfLanguage(a) ? a.path.replace(/^en\//, `${lang}/`) : a.path);
const titleIn = (a) => (inShelfLanguage(a) && a.titles?.[lang]) || a.title;
const linkTo = (a) => at(`/library/${encodeURIComponent(a.in.id)}/${pathOf(a).split("/").map(encodeURIComponent).join("/")}`);
const topicsOnDrive = (topics.topics ?? []).filter((topic) => picks.some((a) => a.topic === topic));
$("topic-list").replaceChildren(...topicsOnDrive.map((topic) => {
  const list = picks.filter((a) => a.topic === topic);
  return el("details", { id: `topic-${topic.id}` },
    el("summary", {}, el("strong", { textContent: topicName(topic) }), el("span", { className: "il-value", textContent: `${list.length}` }),
      icon("chevron-down", "il-chevron")),
    el("ul", {}, ...list.map((a) => el("li", {}, el("a", { href: linkTo(a), textContent: titleIn(a) }),
      el("span", { textContent: a.in.title })))));
}));
$("topic-index-box").hidden = topicsOnDrive.length === 0;
$("topic-index").replaceChildren(...topicsOnDrive.map((topic) => el("li", {},
  el("a", { className: "il-row", href: `#topic-${topic.id}` },
    el("div", { className: "il-body" }, el("span", { className: "il-text" }, el("strong", { textContent: topicName(topic) })),
      icon("chevron-right", "il-chevron"))))));

// /library/#topic-<id> (from the emergency guide or the list beside) opens that topic.
function openTopic() {
  const target = location.hash.startsWith("#topic-") ? document.getElementById(location.hash.slice(1)) : null;
  if (!target || target.tagName !== "DETAILS") return;
  if (input.value) {
    input.value = "";
    search();
  }
  target.open = true;
  target.scrollIntoView();
}
window.addEventListener("hashchange", openTopic);

// Hand-picked articles whose title has every word typed (as a word start,
// accents ignored: "korge" finds "Kõrge").
const words = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
function picked(q) {
  const typed = words(q);
  const seen = new Set();
  return picks.filter((a) => {
    const title = words(titleIn(a));
    if ((filter && a.in.id !== filter) || !typed.length || !typed.every((w) => title.some((t) => t.startsWith(w)))
      || seen.has(linkTo(a))) return false;
    seen.add(linkTo(a));
    return true;
  }).slice(0, 5);
}

// ---------- Search ----------

const input = $("q");
const hits = $("hits");
const noHits = $("no-hits");
const count = $("hit-count");
const more = $("more");
const form = $("search");
input.placeholder = t(lang, "searchLibrary");
input.setAttribute("aria-label", t(lang, "searchLibrary"));

// Shows which books cannot be searched inside yet, and checks again until
// they can.
const preparing = $("preparing");
function showPreparing(list) {
  preparing.hidden = list.length === 0;
  preparing.textContent = list.map((p) => t(lang, "searchPreparing")
    .replace("{book}", p.title).replace("{n}", p.progress)).join(" ");
}
async function watchPreparing() {
  if (none) return;
  const list = (await fetch(at("/api/library")).then((res) => res.json()).catch(() => []))
    .filter((b) => b.search === "preparing" && (!filter || b.id === filter)).map((b) => ({ title: b.title, progress: b.progress ?? 0 }));
  showPreparing(list);
  if (list.length) setTimeout(watchPreparing, 3000);
}
watchPreparing();

// The query's words, marked in an excerpt (with their longer forms).
function highlight(text, q) {
  const words = q.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];
  if (!words.length) return [text];
  const escaped = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`(?:${escaped.join("|")})[\\p{L}\\p{N}]*`, "giu");
  const out = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    out.push(text.slice(last, m.index), el("mark", { textContent: m[0] }));
    last = m.index + m[0].length;
  }
  out.push(text.slice(last));
  return out;
}

const hit = (href, title, tag, snippet) => el("li", {},
  el("a", { href },
    el("span", { className: "hit-tag", textContent: tag }),
    el("span", { className: "hit-title", textContent: title }),
    ...(snippet ? [el("span", { className: "hit-snippet" }, ...snippet)] : []),
    icon("chevron-right", "il-chevron")));

// Six results at first; "Show more results" opens the rest.
const FIRST = 6;
const joined = (names) => new Intl.ListFormat(lang, { type: "conjunction" }).format(names);

function setCount(q, n, all = false) {
  count.className = n === 0 ? "lib-count is-none" : "lib-count";
  const wide = el("span", { className: "cnt-wide" });
  const narrow = el("span", { className: "cnt-narrow" });
  if (n === 0) {
    wide.textContent = narrow.textContent = t(lang, "noResultsCount").replace("{q}", q);
  } else {
    const shown = all ? n : Math.min(n, FIRST);
    wide.textContent = (shown < n ? t(lang, "resultsOf").replace("{shown}", shown.toLocaleString(lang)).replace("{n}", n.toLocaleString(lang))
      : plural(lang, "results", n)).replace("{q}", q);
    narrow.textContent = plural(lang, "resultsShort", n);
  }
  count.replaceChildren(wide, narrow);
}

function setNone(q) {
  setCount(q, 0);
  const names = books.map((b) => b.title);
  $("nr-body").textContent = t(lang, medical ? "noResultsBodyMed" : "noResultsBody")
    .replace("{books}", joined(names)).replace("{med}", medical?.title ?? "");
  $("nr-body-short").textContent = t(lang, "noResultsBodyShort").replace("{books}", joined(names));
}

let request = null;
async function search() {
  const q = input.value.trim();
  history.replaceState(null, "", `${bookPath(filter)}${q ? `?q=${encodeURIComponent(q)}` : location.hash}`);
  request?.abort();
  $("q-clear").hidden = !q;
  form.classList.toggle("has-q", Boolean(q));
  $("topics").hidden = picks.length === 0 || !!q;
  if (!q) {
    hits.replaceChildren();
    hits.hidden = count.hidden = noHits.hidden = more.hidden = true;
    return;
  }
  request = new AbortController();
  const only = filter ? `&book=${encodeURIComponent(filter)}` : "";
  try {
    const found = await (await fetch(at(`/api/library/search?q=${encodeURIComponent(q)}${only}`), { signal: request.signal })).json();
    const first = picked(q);
    const shown = new Set(first.map((a) => decodeURIComponent(linkTo(a))));
    const rest = found.hits.filter((h) => !shown.has(decodeURIComponent(at(h.url))));
    const items = [
      ...first.map((a) => hit(linkTo(a), titleIn(a), `★ ${topicName(a.topic)}`)),
      ...rest.map((h) => hit(at(h.url), h.title, titleOf[h.book] ?? h.book, h.snippet && highlight(h.snippet, q)))];
    items.forEach((item, i) => { item.hidden = i >= FIRST; });
    hits.replaceChildren(...items);
    const n = items.length;
    hits.hidden = n === 0;
    more.hidden = n <= FIRST;
    count.hidden = false;
    noHits.hidden = n > 0;
    if (n === 0) setNone(q); else setCount(q, n);
    showPreparing(found.preparing);
  } catch (err) {
    if (err.name !== "AbortError") {
      count.hidden = false;
      noHits.hidden = false;
      setNone(q);
    }
  }
}

more.addEventListener("click", () => {
  for (const item of hits.children) item.hidden = false;
  more.hidden = true;
  setCount(input.value.trim(), hits.children.length, true);
});

let timer = 0;
input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(search, 150); });
$("q-clear").addEventListener("click", () => {
  input.value = "";
  search();
  input.focus();
});
$("q-cancel").addEventListener("click", () => {
  input.value = "";
  search();
  document.activeElement?.blur();
});
form.addEventListener("submit", (event) => {
  event.preventDefault();
  const first = hits.querySelector("a");
  if (first) location.href = first.href;
});
if (!none) {
  input.value = new URLSearchParams(location.search).get("q") ?? "";
  openTopic();
  search();
  input.focus({ preventScroll: true });
}

// ---------- No books ----------

// Why the library is missing, and what to do about it: in a browser it cannot
// be kept at all; on a drive or in an app it was left out when it was made.
function showNone() {
  const web = document.querySelector("script[data-scope]")?.dataset; // sw.js adds it in the web app
  const android = Boolean(window.VaruAndroid);
  const manage = web ? () => { location.href = `${web.scope}?manage`; }
    : android && window.VaruAndroid.downloads ? () => window.VaruAndroid.downloads()
    : window.VaruDesktop?.manage ? () => window.VaruDesktop.manage() : null;
  const bytes = (manifest.library ?? []).reduce((sum, zim) => sum + (zim.size ?? 0), 0);
  const size = bytes ? t(lang, "libAbout").replace("{size}", formatBytes(bytes)) : t(lang, "libSizeFallback");

  $("none-eyebrow").textContent = t(lang, web ? "libNotBrowser" : android ? "libNotDevice" : "libNotDrive");
  $("none-title").textContent = t(lang, web ? "libBrowserTitle" : "libNoneTitle");
  $("none-body").textContent = t(lang, web ? "libBrowserBody" : android ? "libNoneBodyApp" : "libNoneBodyDrive").replace("{size}", size);

  const cta = $("none-cta");
  if (web) {
    cta.href = siteUrl(lang, "#download");
    cta.textContent = t(lang, "libGetApp");
    cta.hidden = false;
    const link = $("none-link");
    link.href = siteUrl(lang, "#usb");
    link.querySelector("span").textContent = t(lang, "libUsb");
    link.hidden = false;
  } else {
    if (manage) {
      cta.href = "#";
      cta.textContent = t(lang, "libChange");
      cta.addEventListener("click", (event) => { event.preventDefault(); manage(); });
      cta.hidden = false;
    }
    if (!android) {
      // "Choose {b}": the bold part is a name from the installer.
      const step = (number, key, bold, value) => {
        const [before, after = ""] = t(lang, key).split("{b}");
        const mark = el("span", { className: "il-icon", textContent: String(number) });
        return el("li", { className: "il-row" }, mark,
          el("div", { className: "il-body" },
            el("span", { className: "il-text" }, el("strong", {}, before, ...(bold ? [el("b", { textContent: bold })] : []), after)),
            ...(value ? [el("span", { className: "il-value", textContent: value })] : [])));
      };
      $("none-steps").replaceChildren(
        step(1, "libStep1"),
        step(2, "libStep2", t(lang, "libChange")),
        step(3, "libStep3", t(lang, "library"), bytes ? formatBytes(bytes) : ""));
      $("none-note").textContent = t(lang, "libNoneNote").replace("{size}", size);
      $("none-note").hidden = false;
    }
  }
  $("none-steps").hidden = web || android;
}
