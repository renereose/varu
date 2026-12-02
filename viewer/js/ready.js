// The emergency guide: what to do in each situation (guides.json) and a
// tickable list of home supplies, one section at a time (#situations,
// #situation-<id>, #supplies). The radio frequencies are on radio.html and
// the family plan on plan.html; ready.html#radio and #plan lead there.
// The ticks live in this browser's localStorage and nowhere else.

import { pick, plural, store, t } from "./common.js";
import { $, countrySwitch, el, guideSource, readJson, showLoadError, sourceLinks, startPage } from "./guide-data.js";
import { icon } from "./icons.js";

const SUPPLIES_KEY = "varu.supplies";

// The links in old bookmarks, the other pages and the Android app.
const MOVED = { "#radio": "radio.html", "#plan": "plan.html" };
if (MOVED[location.hash]) location.replace(MOVED[location.hash]);

const getJson = (url) => fetch(url).then((res) => (res.ok ? res.json() : {})).catch(() => ({}));
const [{ manifest, lang }, topics] = await Promise.all([startPage("guideTitle"), getJson("topics.json")]);
const source = guideSource(manifest);
let guides = {};

// Each situation's icon, by its id in guides.json.
const ICONS = {
  power: "zap-off", water: "droplet-off", heat: "thermometer-snowflake", communication: "wifi-off",
  warning: "siren", shelter: "shield", evacuation: "log-out", fire: "flame", co: "cloud-fog",
  storm: "cloud-lightning", flood: "waves", lost: "trees", "call-112": "phone",
};
let situations = [];
const textOf = (s) => s[lang] ?? s.en ?? Object.values(s).find((v) => v?.title) ?? {};
const pois = manifest.pois ?? [];
// Same rule as the library page: topics.json names a book without its edition
// month, and a topic is only worth a link if one of its books is on this drive.
const books = await fetch("api/library").then((res) => (res.ok ? res.json() : [])).catch(() => []);
const editions = new Set((Array.isArray(books) ? books : []).map((b) => String(b.id).replace(/_\d{4}-\d{2}$/, "")));
const topicOnDrive = (topic) => (topic.articles ?? []).some((a) => editions.has(a.book));
const topicById = Object.fromEntries((topics.topics ?? []).map((topic) => [topic.id, topic]));

// ---------- When it happens ----------

function renderSituations() {
  situations = guides.situations ?? [];
  $("no-guides").hidden = situations.length > 0;
  $("situation-count").textContent = situations.length ? plural(lang, "guideSituations", situations.length) : "";
  $("situation-list").replaceChildren(...situations.map((s) => el("li", {},
    el("a", { href: `#situation-${s.id}` }, el("span", { className: "sit-icon" }, icon(ICONS[s.id] ?? "life-buoy")),
      el("span", { className: "sit-name", textContent: textOf(s).title }), icon("chevron-right", "chev")))));
  if (!situations.length) $("situation").replaceChildren();
}

// Where to go on from a situation: the nearest place, the radio, the library.
function keepGoing(s) {
  const tiles = [];
  const layer = s.map && manifest.map ? pois.find((p) => p.id === s.map) : null;
  if (layer) {
    tiles.push({ href: `map.html?nearest=${encodeURIComponent(layer.id)}`, icon: "map",
      title: t(lang, "readyNearest").replace("{name}", pick(lang, layer.label) || layer.id), sub: t(lang, "navMap") });
  }
  if (s.radio && guides.radio) {
    tiles.push({ href: "radio.html", icon: "radio", title: t(lang, "readyRadioLink"),
      sub: `${t(lang, "guideShort")} · ${t(lang, "readyRadio")}` });
  }
  for (const id of s.topics ?? []) {
    const topic = topicById[id];
    if (!topic || !topicOnDrive(topic)) continue;
    tiles.push({ href: `library/#topic-${encodeURIComponent(id)}`, icon: "book-open", title: topic[lang] ?? topic.en, sub: t(lang, "library") });
  }
  if (!tiles.length) return [];
  return [el("section", { className: "keep" },
    el("h2", { textContent: t(lang, "keepGoing") }),
    el("ul", { className: "keep-list" }, ...tiles.map((tile) => el("li", {},
      el("a", { className: "keep-tile", href: tile.href }, icon(tile.icon, "keep-icon"),
        el("span", { className: "keep-text" }, el("strong", {}, tile.title, icon("chevron-right", "keep-chev")), el("span", { textContent: tile.sub })))))))];
}

function showSituation(s) {
  const text = textOf(s);
  const steps = text.steps ?? [];
  $("situation").replaceChildren(
    el("a", { className: "m-back", href: "#situations" }, icon("chevron-left"), t(lang, "guideShort")),
    el("header", { className: "sit-head" },
      el("p", { className: "eyebrow", textContent: t(lang, "readyWhen") }),
      el("h2", { className: "sit-title" }, el("span", { textContent: text.title })),
      el("p", { className: "sit-sub", textContent: plural(lang, "steps", steps.length) })),
    el("ol", { className: "steps" }, ...steps.map((step) => el("li", {}, el("span", { textContent: step })))),
    ...keepGoing(s),
    el("div", { className: "sources-box" },
      ...(s.sources?.length ? [el("p", { className: "label", textContent: t(lang, "sources") }),
        el("p", { className: "sources" }, ...sourceLinks(s.sources))] : []),
      el("p", { className: "sources", textContent: t(lang, "guideSourceNote") })));
  for (const a of $("situation-list").querySelectorAll("a")) {
    if (a.hash === `#situation-${s.id}`) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
  }
}

// One section at a time. On a wide screen the list and the open situation
// sit side by side (the first one open); on a phone, one after the other.
function route() {
  const hash = decodeURIComponent(location.hash.slice(1));
  const chosen = hash.startsWith("situation-") ? situations.find((s) => `situation-${s.id}` === hash) : null;
  const section = !chosen && hash === "supplies" && !$("supplies").hidden ? "supplies" : "situations";
  for (const part of document.querySelectorAll(".guide-section")) part.classList.toggle("is-current", part.id === section);
  for (const a of document.querySelectorAll("[data-section]")) {
    if (a.dataset.section === section) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  }
  document.body.classList.toggle("has-situation", Boolean(chosen));
  if (situations.length) showSituation(chosen ?? situations[0]);
  if (chosen || section === "supplies") window.scrollTo(0, 0);
}

// ---------- Home supplies ----------

const saved = readJson(SUPPLIES_KEY, []);
const ticked = new Set(Array.isArray(saved) ? saved.filter((id) => typeof id === "string") : []);
let boxes = [];
const refresh = () => {
  $("supplies-count").textContent = t(lang, "suppliesCount")
    .replace("{n}", boxes.filter((b) => b.checked).length).replace("{total}", boxes.length);
};

function renderSupplies() {
  const supplies = guides.supplies;
  $("supplies").hidden = !supplies;
  for (const a of document.querySelectorAll('[data-section="supplies"]')) a.hidden = !supplies;
  if (!supplies) return;
  const text = supplies[lang] ?? supplies.en ?? {};
  $("supplies-title").textContent = text.title ?? t(lang, "readySupplies");
  $("supplies-intro").textContent = (text.intro ?? "").replace("{days}", supplies.days ?? "");
  boxes = [];
  $("supply-groups").replaceChildren(...(supplies.groups ?? []).map((group) =>
    el("fieldset", { className: "supply-group" },
      el("legend", { className: "label", textContent: group[lang] ?? group.en }),
      el("div", { className: "supply-items" }, ...group.items.map((item) => {
        const box = el("input", { type: "checkbox", checked: ticked.has(item.id) });
        boxes.push(box);
        box.addEventListener("change", () => {
          if (box.checked) ticked.add(item.id); else ticked.delete(item.id);
          store(SUPPLIES_KEY, JSON.stringify([...ticked]));
          refresh();
        });
        return el("label", {}, box, el("span", { textContent: item[lang] ?? item.en }));
      })))));
  refresh();

  $("supplies-sources-box").hidden = !supplies.sources?.length;
  $("supplies-sources").replaceChildren(...sourceLinks(supplies.sources));
}
$("supplies-clear").addEventListener("click", () => {
  if (!confirm(t(lang, "clearConfirm"))) return;
  ticked.clear();
  store(SUPPLIES_KEY, "[]");
  for (const box of boxes) box.checked = false;
  refresh();
});

// ---------- Country ----------

// What the guide shows depends on the country, so a switch draws it all again.
async function renderGuide() {
  const wanted = source.region;
  let loaded;
  try {
    loaded = await source.guides(wanted);
  } catch {
    if (wanted !== source.region) return;
    document.body.classList.add("guide-failed");
    showLoadError($("guide-error"), lang, renderGuide);
    return;
  }
  if (wanted !== source.region) return; // another country was chosen meanwhile
  document.body.classList.remove("guide-failed");
  $("guide-error").hidden = true;
  guides = loaded;
  renderSituations();
  renderSupplies();
  route();
}

countrySwitch($("country-switch"), lang, source, renderGuide);
await renderGuide();
window.addEventListener("hashchange", route);
