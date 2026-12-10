// The web app's install page: two choices (the country, what to include),
// then the download. download.js saves the files in the browser's private
// storage, and sw.js serves them under app/, several countries as one drive.
// The strings are in strings.js, the language and appearance in ../site.js.
"use strict";

// Icons drawn inline: Lucide (https://lucide.dev), ISC License, Copyright (c)
// 2026 Lucide Icons and Contributors; the arrows, check, download, info and
// search come from Feather, MIT License, Copyright (c) 2013-present Cole
// Bemis. Permission to use, copy, modify, and/or distribute this software for
// any purpose with or without fee is hereby granted, provided that the above
// copyright notice and this permission notice appear in all copies. THE
// SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
// REGARD TO THIS SOFTWARE.
const ICONS = {
  "check": '<path d="M20 6 9 17l-5-5"/>',
  "chevron-left": '<path d="m15 18-6-6 6-6"/>',
  "chevron-right": '<path d="m9 18 6-6-6-6"/>',
  "circle-alert": '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
  "calendar": '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
  "download": '<path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/>',
  "hard-drive": '<line x1="22" x2="2" y1="12" y2="12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/><line x1="6" x2="6.01" y1="16" y2="16"/><line x1="10" x2="10.01" y1="16" y2="16"/>',
  "info": '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  "refresh-cw": '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  "triangle-alert": '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  "wifi-off": '<path d="M12 20h.01"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/><path d="M5 12.859a10 10 0 0 1 5.17-2.69"/><path d="M19 12.859a10 10 0 0 0-2.007-1.523"/><path d="M2 8.82a15 15 0 0 1 4.177-2.643"/><path d="M22 8.82a15 15 0 0 0-11.288-3.764"/><path d="m2 2 20 20"/>',
  "map": '<path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z"/><path d="M15 5.764v15"/><path d="M9 3.236v15"/>',
  "map-pin": '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  "navigation": '<polygon points="3 11 22 2 13 21 11 13 3 11"/>',
  "search": '<path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/>',
  "life-buoy": '<circle cx="12" cy="12" r="10"/><path d="m4.93 4.93 4.24 4.24"/><path d="m14.83 9.17 4.24-4.24"/><path d="m14.83 14.83 4.24 4.24"/><path d="m9.17 14.83-4.24 4.24"/><circle cx="12" cy="12" r="4"/>',
  "book-open": '<path d="M12 5v16"/><path d="M20.001 19A2 2 0 0022 17V5a2 2 0 00-1.999-2L16 3.002A5 5 0 0012 5a5 5 0 00-4-2H4a2 2 0 00-2 2v12a2 2 0 001.999 2H8a5 5 0 014 2 5 5 0 014-2z"/>',
  "list-checks": '<path d="M13 5h8"/><path d="M13 12h8"/><path d="M13 19h8"/><path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/>',
  "trash": '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  "share": '<path d="M12 2v13"/><path d="m16 6-4-4-4 4"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/>',
};
// The parts of a region, in the order they download. choice: what leaves
// it out in step 2 (download.js knows the same names); none for the app.
// tile: the icon and its colour in the lists.
const PARTS = [
  { key: "partApp", tile: ["life-buoy", "#1f4d3f"], has: (p) => !/^pois\/|^library\/|\.(pmtiles|places|graph)$/.test(p) },
  { key: "partLayers", choice: "map", tile: ["map-pin", "#5b3a29"], has: (p) => p.startsWith("pois/") },
  { key: "partBooks", choice: "books", tile: ["book-open", "#b8860b"], has: (p) => p.startsWith("library/") },
  { key: "partPlaces", choice: "places", tile: ["search", "#5e5ce6"], has: (p) => p.endsWith(".places") },
  { key: "partRoads", choice: "roads", tile: ["navigation", "#d9730d"], has: (p) => p.endsWith(".graph") },
  { key: "partMap", choice: "map", tile: ["map", "#1f6fd1"], has: (p) => p.endsWith(".pmtiles") },
];
// Step 2. Search and directions are used on the map, so they need it.
const CHOICES = [
  { key: "partApp", tile: ["life-buoy", "#1f4d3f"] },
  { id: "map", key: "partMap", tile: ["map", "#1f6fd1"] },
  { id: "places", key: "partPlaces", tile: ["search", "#5e5ce6"], needs: "map" },
  { id: "roads", key: "partRoads", tile: ["navigation", "#d9730d"], needs: "map" },
  { id: "books", key: "partBooks", tile: ["book-open", "#b8860b"] },
];
// Only countries whose list has handbooks offer them.
const offered = (choice) => choice.id !== "books" || Object.values(s.lists).some((list) => list.files.some((f) => f.path.startsWith("library/")));
const STEPS = ["stepCountry", "stepInclude", "stepInstall"];
// The browser's languages, to choose its country (one whose first language it is).
const spoken = VaruSite.spoken;

const $ = (id) => document.getElementById(id);
const ROOT = new URL("../", location.href); // the site: this page is install/
const up = (path) => new URL(path, ROOT).href;
const ua = navigator.userAgent;
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const ipad = /iPad/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const ios = /iPhone|iPod/.test(ua) || ipad;
// Desktop Safari: a Dock app keeps its own storage, as a Home Screen app does.
const dockSafari = !ios && /Safari\//.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox|FxiOS|CriOS|Android/.test(ua) && navigator.maxTouchPoints === 0;

const lang = () => VaruSite.lang;
const t = (key, vars = {}) => (STRINGS[lang()][key] ?? STRINGS.en[key]).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
const size = (bytes) => bytes < 1e6 && bytes > 0
  ? `${new Intl.NumberFormat(lang()).format(Math.max(1, Math.round(bytes / 1e3)))} kB`
  : bytes < 1e9
  ? `${new Intl.NumberFormat(lang()).format(Math.max(1, Math.round(bytes / 1e6)))} MB`
  : `${new Intl.NumberFormat(lang(), { maximumFractionDigits: 1 }).format(bytes / 1e9)} GB`;
const date = (iso) => new Date(iso).toLocaleDateString(lang() === "en" ? "en-GB" : lang(), { dateStyle: "long" });
const svg = (name, cls = "i") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] ?? ""}</svg>`;
function el(tag, props = {}, ...children) {
  const { attrs, ...rest } = props;
  const node = Object.assign(document.createElement(tag), rest);
  for (const [k, v] of Object.entries(attrs ?? {})) node.setAttribute(k, v);
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}
const icon = (name, cls = "i") => el("span", { innerHTML: svg(name, cls) }).firstChild;

// ---------- state ----------

const s = {
  screen: "loading", // loading, setup, progress, stopped, done, ios, dock, notice, inapp (nothing: the page's top notice)
  step: 1,
  fresh: false, // done: just finished, not a return visit
  regions: null, // data/regions.json: the countries, the first the default
  chosen: [], // the ones chosen, in that list's order: the first is home
  lists: {}, // region -> its data/<region>/files.json, once fetched
  installed: null, // the saved drive's state, when an install finished
  free: null, // bytes this browser offers, if it says
  persisted: undefined, // whether the browser promised to keep the files
  prompt: null, // the browser's own "install app" prompt
  without: new Set(), // the parts left out
  samples: [], // [time, bytes] of the last seconds, for the speed
  last: { done: 0, path: "" }, // the latest progress, for the stopped screen
  skipDock: false,
  notice: null, // { glyph, title, text, actions, alert }
};
const regionName = (id) => {
  const region = s.regions?.find((r) => r.id === id);
  return region ? region.name[lang()] ?? region.name.en : "";
};
// "Estonia and Latvia".
const names = (ids) => new Intl.ListFormat(lang(), { type: "conjunction" }).format(ids.map(regionName).filter(Boolean));
const name = () => names(s.chosen);
// What is left out, with what needs a part that is left out.
const dependents = (set) => new Set([...set, ...CHOICES.filter((c) => c.needs && set.has(c.needs)).map((c) => c.id)]);
const without = () => dependents(s.without);
const picked = () => PARTS.filter((part) => !without().has(part.choice));
// What a country brings: beside home, only its own data and guide, as
// the app, varu.wasm and version are the same in all (download.js).
const shared = (p) => p !== "app/guides.json" && (p.startsWith("app/") || p === "varu.wasm" || p === "version");
const filesOf = (id, home) => (s.lists[id]?.files ?? []).filter((f) => id === home || !shared(f.path));
const bytes = (parts, ids = s.chosen, home = s.chosen[0]) => ids.flatMap((id) => filesOf(id, home)).filter((f) => parts.some((part) => part.has(f.path))).reduce((n, f) => n + f.size, 0);
const total = () => bytes(picked());
const partSize = (part) => bytes([part]);
// The saved countries are the latest (s.installed.update is against their own lists).
const current = () => s.installed && s.installed.regions.every((id) => s.lists[id]) && s.installed.update === 0;
const replacing = () => s.installed && s.installed.regions.join() !== s.chosen.join();
const short = () => s.free !== null && s.free < total() * 1.05;
// What is saved, by part: sizes of the installed countries' files.
const savedParts = () => PARTS.filter((part) => !dependents(new Set(s.installed?.without ?? [])).has(part.choice));
const savedBytes = () => s.installed ? bytes(savedParts(), s.installed.regions, s.installed.regions[0]) : 0;

// ---------- building blocks ----------

// Text with {icon} in it: the share glyph.
const withIcon = (text, name) => text.split("{icon}").flatMap((part, i, all) => (i < all.length - 1 ? [part, icon(name, "i inline-icon")] : [part]));

const head = ({ back = false, eyebrow, title, lead, mark, alert = false }) => el("div", { className: "head" },
  back ? el("button", { type: "button", className: "back", onclick: goBack }, icon("chevron-left"), t("stepCountry")) : null,
  mark ? el("span", { className: "done-mark" }, icon(mark)) : null,
  eyebrow ? el("p", { className: "eyebrow", textContent: eyebrow }) : null,
  el("h1", { id: "h1", tabIndex: -1, textContent: title }),
  lead ? el("p", { className: "lead", textContent: lead, attrs: alert ? { role: "alert" } : {} }) : null);

const group = ({ header, foot, cls = "" }, ...rows) => el("div", { className: `group ${cls}` },
  header ? el("p", { className: "group-head", textContent: header }) : null,
  el("div", { className: "list" }, ...rows),
  foot ? el("p", { className: "group-foot", textContent: foot }) : null);

function row({ tag = "div", lead, title, sub, trail, before, titleClass = "", props = {} }) {
  const { titleId, ...rest } = props;
  return el(tag, { className: `row${lead ? " lead" : ""}${sub ? "" : " plain"}`, ...rest }, before,
    lead ? el("span", { className: "slot" }, lead) : null,
    el("span", { className: "inner" },
      el("span", { className: "txt" }, el("span", { className: `title ${titleClass}`, ...(titleId ? { id: titleId } : {}), textContent: title }),
        sub ? el("span", { className: "sub" }, sub) : null),
      trail));
}
const trail = (...children) => el("span", { className: "trail" }, ...children);
const tile = ([name, color]) => el("span", { className: "tile-icon", style: `background:${color}` }, icon(name));

const alertCard = (glyph, title, text, role = "status") => el("div", { className: "alert", attrs: { role } }, icon(glyph),
  el("div", { className: "alert-body" }, title ? el("h2", { textContent: title }) : null, el("p", { textContent: text })));

function button(label, { primary = false, glyph, block = false, onclick, href, attrs } = {}) {
  const props = { className: `btn ${primary ? "btn-primary" : "btn-secondary"}${block ? " btn-block" : ""}`, onclick, attrs };
  if (href) return el("a", { ...props, href }, glyph ? icon(glyph) : null, label);
  return el("button", { ...props, type: "button" }, glyph ? icon(glyph) : null, label);
}
const linkRow = (label, href, onclick) => el(href ? "a" : "button", { className: "linkrow", ...(href ? { href } : { type: "button" }), onclick }, label, icon("chevron-right"));

// ---------- the views: what each screen shows ----------

// Step 1: the country.
function viewCountries() {
  const content = [
    head({ eyebrow: t("stepOf", { n: 1, total: STEPS.length }), title: t("countryHeading"), lead: t("lead") }),
    group({ header: t("countriesHeader"), foot: t("countryHint") },
      ...s.regions.map((region) => {
        const on = s.chosen.includes(region.id);
        const box = el("input", { type: "checkbox", className: "pick", value: region.id, checked: on });
        box.dataset.key = `region-${region.id}`;
        box.addEventListener("change", () => choose(region.id, box.checked));
        return row({
          tag: "label", before: box, lead: el("span", { className: "circle" }, icon("check")), title: regionName(region.id),
          sub: on && region.id === s.chosen[0] && s.chosen.length > 1 ? t("homeSub") : null,
          trail: trail(el("span", { textContent: size(on ? bytes(picked(), [region.id]) : region.size) })),
        });
      })),
    linkRow(t("tryLive"), up(`live/${s.chosen[0]}/`)),
  ];
  return { title: t("stepCountry"), step: 1, content, aside: setupSummary({ button: button(t("next"), { primary: true, block: true, onclick: goNext }) }),
    bar: setupBar({ left: t("barDownload", { size: size(total()) }), right: t("barFree", { free: size(s.free ?? 0) }), hideRight: s.free === null, onclick: goNext, label: t("next") }) };
}

// Step 2: what to include.
function viewInclude() {
  const warn = short();
  const rows = CHOICES.filter(offered).map((choice) => {
    const blocked = choice.needs && s.without.has(choice.needs);
    const on = !s.without.has(choice.id) && !blocked;
    const sz = size(bytes(PARTS.filter((part) => part.choice === choice.id)));
    const id = choice.id ?? "app";
    const sub = el("span", {}, el("span", { className: "size-in-sub", textContent: `${sz} · ` }), t(blocked ? "needsMap" : `${choice.key}Hint`));
    const sizeText = el("span", { className: "sz", id: `cs-${id}`, textContent: sz });
    if (!choice.id) return row({ lead: tile(choice.tile), title: t(choice.key), sub, trail: trail(sizeText, el("span", { className: "spacer" })), props: { titleId: `ct-${id}` } });
    const box = el("input", { type: "checkbox", className: "switch", checked: on, disabled: blocked, attrs: { role: "switch", "aria-labelledby": `ct-${id} cs-${id}` } });
    box.dataset.key = `choice-${id}`;
    if (blocked) { box.setAttribute("aria-disabled", "true"); box.setAttribute("aria-describedby", `cd-${id}`); sub.id = `cd-${id}`; }
    box.addEventListener("change", () => {
      if (box.checked) s.without.delete(choice.id); else s.without.add(choice.id);
      render();
    });
    return row({ tag: "label", lead: tile(choice.tile), title: t(choice.key), sub, trail: trail(sizeText, box), props: { titleId: `ct-${id}` } });
  });
  const library = row({ lead: tile(["book-open", "#aeaeb2"]), title: t("partLibrary"), sub: t("partLibraryHint"), titleClass: "dim", props: { attrs: { "aria-disabled": "true" } } });
  const persistNote = s.persisted === false ? t("mayDeleteNote") : null;
  const content = [
    head({ back: true, eyebrow: t("stepOf", { n: 2, total: STEPS.length }), title: t("includeHeading"), lead: t("includeHint") }),
    replacing() ? alertCard("circle-alert", null, t("replaceNote", { region: name(), installed: names(s.installed.regions) || "Varu" })) : null,
    warn ? alertCard("triangle-alert", t("noRoomTitle"), t("noSpace", { free: size(s.free), size: size(total()) })) : null,
    group({ header: s.chosen.length > 1 ? t("countriesHeader") : name(), foot: t("needsMapNote") }, ...rows, library),
    group({ header: t("thisBrowser"), foot: persistNote, cls: "mobile-only" },
      row({ title: t("rowSize"), trail: trail(el("span", { textContent: size(total()) })) }),
      row({ title: t("spaceOffers"), trail: trail(el("span", { textContent: s.free === null ? t("unknown") : size(s.free) })) })),
  ];
  const label = t(warn ? "installAnyway" : "install");
  return { title: t("stepInclude"), step: 2, content,
    aside: setupSummary({ button: button(label, { primary: true, block: true, onclick: install }), keep: t("keepWhile"), note: persistNote, warn }),
    bar: setupBar(warn
      ? { left: t("needs", { size: size(total()) }), right: t("aboutFree", { free: size(s.free) }), warnRight: true, onclick: install, label }
      : { left: t("barDownload", { size: size(total()) }), right: t("barKeep"), onclick: install, label }) };
}

// "Your Varu", beside the steps on a wide screen.
function summaryCard({ facts, sizeLabel, sizeValue, fill, full, freeText, warnFree, button: action, keep, note }) {
  const fact = ([glyph, label, value]) => el("div", { className: "fact" }, el("dt", {}, icon(glyph), label), el("dd", { textContent: value }));
  return [
    el("h2", { id: "summary-title", textContent: t("yourVaru") }),
    el("dl", { className: "facts" }, ...facts.map(fact)),
    el("hr"),
    el("div", { className: "size-block" },
      el("div", { className: "size-row" }, el("span", { textContent: sizeLabel }), el("strong", { textContent: sizeValue })),
      el("div", { className: `space${full ? " full" : ""}` }, el("span", { style: `width:${fill}%` })),
      freeText ? el("p", { className: `free${warnFree ? " warn" : ""}`, textContent: freeText }) : null),
    action ?? null,
    keep ? el("p", { className: "keep", textContent: keep }) : null,
    note ? el("p", { className: "note" }, icon("info"), note) : null,
  ];
}
const countryFact = () => ["map", t(s.chosen.length > 1 ? "rowCountries" : "rowCountry"), name()];
function setupSummary({ button: action, keep, note, warn = short() }) {
  return summaryCard({
    facts: [countryFact(), ["hard-drive", t("rowWhere"), t("where")], ["wifi-off", t("works"), t("offlineWorks")]],
    sizeLabel: t("rowSize"), sizeValue: size(total()),
    fill: warn ? 100 : s.free ? Math.min(100, (100 * total()) / s.free) : 0, full: warn,
    freeText: s.free === null ? null : warn ? t("aboutFree", { free: size(s.free) }) : t("freeIn", { free: size(s.free) }), warnFree: warn,
    button: action, keep, note,
  });
}
// The bar at the bottom on a narrow screen: the facts and the button.
function setupBar({ left, right, hideRight = false, warnRight = false, onclick, label }) {
  return [
    el("p", { className: "bar-line" }, el("strong", { textContent: left }), hideRight ? null : el("span", { className: warnRight ? "warn" : "", textContent: right })),
    button(label, { primary: true, block: true, onclick }),
  ];
}

// Step 3: downloading, and the same screen when it stopped.
function progressBlock(stopped) {
  return [
    el("div", { className: "progress" },
      el("div", { className: "progress-row" }, el("strong", { id: "prog-name" }), el("span", { id: "prog-amount" })),
      el("div", { className: `bar${stopped ? " stopped" : ""}`, id: "prog-bar", attrs: { role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "1", "aria-valuenow": "0", "aria-label": t("savingHeading") } }, el("span")),
      el("p", { className: "speed", id: "prog-speed" }),
      el("p", { className: "sr", id: "prog-live", attrs: { "aria-live": "polite" } })),
    el("div", { className: "group" }, el("p", { className: "group-head", textContent: name() }), el("div", { className: "list", id: "parts" }),
      el("p", { className: "group-foot", textContent: t("partsNote") })),
  ];
}
function viewProgress() {
  return { title: t("savingHeading"), step: 3,
    content: [head({ eyebrow: t("stepOf", { n: 3, total: STEPS.length }), title: t("savingHeading"), lead: t("keepOpen") }), ...progressBlock(false)],
    aside: summaryCard({ facts: [countryFact(), ["hard-drive", t("rowWhere"), t("where")], ["wifi-off", t("works"), t("offlineWorks")]],
      sizeLabel: t("rowSize"), sizeValue: size(total()), fill: s.free ? Math.min(100, (100 * total()) / s.free) : 0, full: short(),
      freeText: s.free === null ? null : t("freeIn", { free: size(s.free) }), note: t("screenNote") }),
    after: () => fillProgress(s.last.done, s.last.path, false) };
}
function viewStopped() {
  return { title: t("stoppedTitle"), step: 3,
    content: [
      head({ eyebrow: t("stepOf", { n: 3, total: STEPS.length }), title: t("stoppedTitle"), lead: t("failed"), alert: true }),
      ...progressBlock(true),
      el("div", { className: "actions" }, button(t("carryOn"), { primary: true, glyph: "refresh-cw", onclick: install }), button(t("change"), { onclick: () => again(2) })),
    ],
    aside: summaryCard({ facts: [countryFact(), ["hard-drive", t("rowWhere"), t("where")], ["wifi-off", t("works"), t("offlineWorks")]],
      sizeLabel: t("rowSize"), sizeValue: size(total()), fill: s.free ? Math.min(100, (100 * total()) / s.free) : 0, full: short(),
      freeText: s.free === null ? null : t("freeIn", { free: size(s.free) }), note: t("stoppedNote") }),
    after: () => fillProgress(s.last.done, s.last.path, true) };
}

// "12 MB/s · about 3 min left", from the last few seconds.
function speed(done, sum) {
  const now = performance.now();
  s.samples.push([now, done]);
  while (s.samples.length > 2 && now - s.samples[0][0] > 5000) s.samples.shift();
  const [then, before] = s.samples[0];
  if (now - then < 1500) return "";
  const rate = ((done - before) * 1000) / (now - then);
  if (rate <= 0) return "";
  const secs = (sum - done) / rate;
  const fast = `${new Intl.NumberFormat(lang(), { maximumFractionDigits: rate < 1e7 ? 1 : 0 }).format(rate / 1e6)} MB`;
  return `${t("speed", { speed: fast })} · ${secs < 60 ? t("leftSoon") : t("left", { n: Math.ceil(secs / 60) })}`;
}

let lastSpoken = 0;
function fillProgress(done, path, stopped) {
  if (!$("prog-bar")) return;
  const sum = total();
  const parts = picked();
  // manifest.json comes last and closes the install: keep the last part going.
  const now = path === "manifest.json" ? parts.length - 1 : Math.max(0, parts.findIndex((p) => p.has(path ?? "")));
  const before = parts.slice(0, now).reduce((n, p) => n + partSize(p), 0);
  const inPart = Math.max(0, Math.min(partSize(parts[now]), done - before));
  $("prog-name").textContent = stopped ? t("stoppedAt", { part: t(parts[now].key) }) : t(parts[now].key);
  $("prog-amount").textContent = t("of", { done: size(done), total: size(sum) });
  $("prog-bar").setAttribute("aria-valuenow", String(sum ? done / sum : 0));
  $("prog-bar").firstElementChild.style.width = `${sum ? (100 * done) / sum : 0}%`;
  const rate = stopped ? "" : speed(done, sum);
  $("prog-speed").textContent = rate;
  const at = performance.now();
  if (!stopped && at - lastSpoken > 5000) {
    lastSpoken = at;
    $("prog-live").textContent = `${t("of", { done: size(done), total: size(sum) })} ${rate}`;
  }
  $("parts").replaceChildren(...parts.map((part, i) => {
    const mini = i === now ? el("span", { className: `mini${stopped ? " stopped" : ""}` }, el("span", { style: `width:${partSize(part) ? (100 * inPart) / partSize(part) : 0}%` })) : null;
    const sub = i === now ? el("span", {}, t(stopped ? "stoppedPart" : "of", stopped ? { done: size(inPart), size: size(partSize(part)) } : { done: size(inPart), total: size(partSize(part)) }), mini) : null;
    return row({
      lead: tile(part.tile), title: t(part.key), sub, titleClass: i === now ? "strong" : i > now ? "muted" : "",
      trail: trail(i === now ? null : el("span", { textContent: size(partSize(part)) }), i < now ? icon("check", "i ok") : null),
    });
  }));
}

// Done (just finished) and Manage (saved here before).
function viewDone() {
  const inst = s.installed;
  const region = names(inst.regions) || "Varu";
  const lead = inst.built ? t("doneMade", { region, date: date(inst.built) }) : t(inst.regions.length > 1 ? "doneTextMany" : "doneText", { region });
  const known = inst.regions.every((id) => s.lists[id]);
  const saved = known ? savedBytes() : 0;
  const lacking = dependents(new Set(inst.without ?? []));
  const savedRows = CHOICES.filter(offered).map((choice) => {
    const left = choice.id && lacking.has(choice.id);
    const sz = left ? t("notIncluded") : known ? size(bytes(PARTS.filter((part) => part.choice === choice.id), inst.regions, inst.regions[0])) : "";
    return row({ lead: tile(choice.tile), title: t(choice.key), trail: trail(el("span", { textContent: sz })) });
  });
  const content = [
    head({ mark: s.fresh ? "check" : null, eyebrow: s.fresh ? null : t(ios && standalone ? (ipad ? "installedIpad" : "installedIphone") : "installedHere"),
      title: s.fresh ? t("doneTitle") : t("onDevice"), lead }),
    el("div", { className: "actions" },
      button(t("open"), { primary: true, href: up("app/"), attrs: { id: "open" }, onclick: openApp }),
      s.prompt && !standalone ? button(t("addApp"), { glyph: "download", onclick: addApp }) : null),
    known && !current() ? el("div", { className: "update" }, el("div", {}, el("h2", { textContent: t("newer") }), el("p", { textContent: t("newerBody") })),
      button(t("update", { size: size(inst.update) }), { primary: true, onclick: update })) : null,
    s.persisted === false ? alertCard("triangle-alert", t("mayDeleteTitle"), t("notPersisted")) : null,
    s.fresh ? null : group({ header: t("whatSaved"), foot: known ? t("totalFree", { total: size(saved), free: size(s.free ?? 0) }) : null, cls: "" }, ...savedRows),
    group({ header: t("manage") },
      row({ tag: "button", lead: tile(["list-checks", "#8e8e93"]), title: t("change"), trail: trail(icon("chevron-right")), props: { type: "button", onclick: () => again(2) } }),
      row({ tag: "button", lead: tile(["trash", "#8e8e93"]), title: t("remove"), sub: el("span", { className: "hide-mobile", textContent: t("removeSub") }),
        trail: trail(icon("chevron-right")), props: { type: "button", onclick: remove } })),
  ];
  return { title: s.fresh ? t("doneTitle") : t("onDevice"), step: null, content,
    aside: summaryCard({
      facts: [["map", t(inst.regions.length > 1 ? "rowCountries" : "rowCountry"), region],
        ["calendar", t("madeOn"), inst.built ? date(inst.built) : t("unknown")], ["hard-drive", t("rowWhere"), t("where")]],
      sizeLabel: t("saved"), sizeValue: known ? size(saved) : t("unknown"), fill: s.free && saved ? Math.min(100, (100 * saved) / (s.free + saved)) : 0,
      freeText: s.free === null ? null : t("freeStill", { free: size(s.free) }) }) };
}

// iPhone, iPad and desktop Safari: a Home Screen or Dock app keeps its own
// storage, so it is added first and the download made from there.
function viewAddFirst() {
  const dock = s.screen === "dock";
  const steps = dock
    ? [[t("dock1"), t("dock1Sub")], [t("dock2"), t("dock2Sub")], [t("dock3"), t("dock3Sub")]]
    : [[t("iosStep1", { icon: "{icon}" }), t("iosStep1Sub")], [t("iosStep2"), t("iosStep2Sub")], [t("iosStep3"), t("iosStep3Sub")]];
  const title = t(dock ? "dockFirstTitle" : "iosFirstTitle");
  return { title, step: null, alone: true,
    content: [
      head({ eyebrow: t(dock ? "dockEyebrow" : "iosEyebrow"), title, lead: t(dock ? "dockLead" : "iosLead") }),
      el("div", { className: "group" }, el("div", { className: "list" }, ...steps.map(([heading, sub], i) => row({
        lead: el("span", { className: "num-circle", textContent: String(i + 1) }), title: "", sub,
        props: { titleId: `step-${i}` },
      })))),
      s.chosen.length ? linkRow(t("tryLive"), up(`live/${s.chosen[0]}/`)) : null,
      dock ? linkRow(t("dockSkip"), null, () => { s.skipDock = true; start(); }) : null,
    ],
    after: () => steps.forEach(([heading], i) => $(`step-${i}`).replaceChildren(...withIcon(heading, "share"))) };
}

const VIEWS = { setup: () => (s.step === 1 ? viewCountries() : viewInclude()), progress: viewProgress, stopped: viewStopped, done: viewDone, ios: viewAddFirst, dock: viewAddFirst };

// ---------- drawing ----------

function render(focus = false) {
  $("page-title").textContent = t("pageTitle");
  $("loading").hidden = s.screen !== "loading";
  $("notice").hidden = s.screen !== "notice";
  const view = s.screen === "loading" || s.screen === "notice" || s.screen === "inapp" ? null : VIEWS[s.screen]();
  $("layout").hidden = !view;
  const asideBox = $("summary");
  const bar = $("actionbar");
  const keep = document.activeElement?.dataset?.key;
  if (s.screen === "notice") {
    const n = s.notice;
    $("notice").replaceChildren(icon(n.glyph), el("h1", { id: "h1", tabIndex: -1, textContent: t(n.title) }), el("p", { textContent: t(n.text) }),
      el("div", { className: "actions" }, ...n.actions()));
    $("notice").setAttribute("role", "alert");
    document.title = `${t(n.title)} · Varu`;
  }
  if (view?.step) {
    $("steps").setAttribute("aria-label", t("stepsLabel"));
    $("steps").replaceChildren(...STEPS.map((key, i) => {
      const li = el("li", { className: i + 1 < view.step ? "before" : i + 1 > view.step ? "after" : "", textContent: t(key) });
      if (i + 1 === view.step) li.setAttribute("aria-current", "step");
      return li;
    }));
  }
  $("steps").hidden = !view?.step;
  if (!view) { bar.hidden = true; if (focus) $("h1")?.focus(); return; }
  document.title = `${view.title} · Varu`;
  $("content").replaceChildren(...view.content.filter(Boolean));
  asideBox.hidden = !view.aside;
  asideBox.replaceChildren(...(view.aside ?? []).filter(Boolean));
  $("layout").classList.toggle("alone", !view.aside);
  bar.hidden = !view.bar;
  bar.setAttribute("aria-label", t("yourVaru"));
  bar.replaceChildren(...(view.bar ?? []).filter(Boolean));
  view.after?.();
  if (focus) $("h1")?.focus();
  else if (keep) document.querySelector(`[data-key="${keep}"]`)?.focus();
}
function go(screen, step = s.step) {
  s.screen = screen;
  s.step = step;
  render(true);
  window.scrollTo(0, 0);
}
VaruSite.onLang(() => render());

function showNotice(glyph, title, text, actions) {
  s.notice = { glyph, title, text, actions };
  go("notice");
}

// ---------- steps and history ----------

function goNext() {
  history.pushState({ step: 2 }, "");
  go("setup", 2);
}
function goBack() {
  if (history.state?.step === 2) history.back(); else go("setup", 1);
}
addEventListener("popstate", (event) => {
  if (s.screen === "setup") go("setup", event.state?.step ?? 1);
});

// ---------- storage ----------

// What download.js, which keeps the saved files, says about them:
// { installed, region (home), regions, built, update (bytes the lists,
// home first, would fetch) }.
function readInstalled(lists = null) {
  return new Promise((resolve) => {
    const worker = new Worker(up("download.js"));
    const done = (data) => {
      worker.terminate();
      if (data?.migrated) navigator.serviceWorker.controller?.postMessage("reload");
      resolve(data?.installed ? data : null);
    };
    worker.onmessage = ({ data }) => done(data);
    worker.onerror = () => done(null);
    worker.postMessage({ status: true, lists });
  });
}

const fetchJSON = (url) => fetch(url, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

// A country's files.json, fetched the first time.
const listOf = async (id) => (s.lists[id] ??= await fetchJSON(up(`data/${id}/files.json`)));

// Ticks a country, or unticks it unless it is the only one. A country
// whose list does not come stays unticked.
async function choose(id, on = true) {
  if (!on) {
    if (s.chosen.length > 1) s.chosen = s.chosen.filter((c) => c !== id);
  } else if (await listOf(id)) {
    s.chosen = s.regions.map((r) => r.id).filter((c) => c === id || s.chosen.includes(c));
  }
  render();
}

// Chooses these countries, those whose lists come; else stays as before.
async function chooseAll(ids) {
  const got = (await Promise.all(ids.map(async (id) => (await listOf(id)) && id))).filter(Boolean);
  if (got.length) s.chosen = s.regions.map((r) => r.id).filter((id) => got.includes(id));
}

async function readFree() {
  const { quota, usage = 0 } = (await navigator.storage.estimate?.().catch(() => null)) ?? {};
  // What an update replaces is already counted in usage; leave it be.
  return quota ? quota - usage : null;
}

// ---------- installing ----------

async function install() {
  s.samples = [];
  s.last = { done: 0, path: "" };
  go("progress", 3);
  await takenOver;
  s.persisted = await navigator.storage.persist?.().catch(() => false);
  let lock = await navigator.wakeLock?.request("screen").catch(() => null);
  const relock = async () => {
    if (document.visibilityState === "visible" && lock?.released) lock = await navigator.wakeLock.request("screen").catch(() => null);
  };
  document.addEventListener("visibilitychange", relock);
  const worker = new Worker(up("download.js"));
  // It fetches in the order of PARTS, so the list fills from the top.
  worker.postMessage({
    regions: s.chosen.map((id) => ({ base: up(`data/${id}/`), list: s.lists[id] })),
    without: [...without()],
  });
  let latest = null; // progress comes in per chunk; draw it once a frame
  worker.onmessage = async ({ data }) => {
    if ("done" in data) {
      s.last = data;
      if (!latest) requestAnimationFrame(() => { latest = null; fillProgress(s.last.done, s.last.path, false); });
      latest = data;
      return;
    }
    worker.terminate();
    document.removeEventListener("visibilitychange", relock);
    lock?.release().catch(() => {});
    if (data.error) {
      console.error("Varu: the download stopped:", data.error);
      go("stopped", 3);
      return;
    }
    (await navigator.serviceWorker.ready).active?.postMessage("reload");
    s.installed = await readInstalled(s.chosen.map((id) => s.lists[id]));
    s.fresh = true;
    go("done");
  };
}

// ---------- start ----------

// A new sw.js waits to take over until no page is loading through it
// (sw.js). This page loads nothing more once it is drawn, so it lets it
// then; installing and opening Varu wait for that, so the app is the new
// one and reads what this version of the page saves.
let takenOver = Promise.resolve();
async function takeOver() {
  const registration = await navigator.serviceWorker.getRegistration(ROOT.href).catch(() => null);
  if (!registration || !navigator.serviceWorker.controller) return; // the first one takes over by itself
  await Promise.race([registration.update().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 5000))]);
  const worker = registration.installing ?? registration.waiting;
  if (!worker) return;
  await new Promise((resolve) => {
    navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true });
    setTimeout(resolve, 10000);
    const go = () => {
      if (worker.state === "installed") worker.postMessage("takeOverNow");
      if (worker.state === "redundant") resolve();
    };
    worker.addEventListener("statechange", go);
    go();
  });
}

// The first screen once everything is read.
function start() {
  if (!standalone && !s.skipDock && (ios || dockSafari)) return go(ios ? "ios" : "dock");
  if (!s.chosen.length) {
    return showNotice("wifi-off", "offlineTitle", "offline", () => [button(t("retry"), { primary: true, glyph: "refresh-cw", onclick: () => location.reload() })]);
  }
  history.replaceState({ step: 1 }, "");
  go("setup", 1);
}

async function main() {
  $("loading").textContent = t("loading");
  render();
  const supported = "serviceWorker" in navigator && navigator.storage?.getDirectory && await new Promise((resolve) => {
    const worker = new Worker(up("download.js"));
    worker.onmessage = ({ data }) => { worker.terminate(); resolve(data.supported); };
    worker.onerror = () => resolve(false);
    worker.postMessage({ check: true });
  });
  if (!supported) {
    // In another app's browser the notice at the top says why and what to do.
    if (VaruSite.inApp) return go("inapp");
    showNotice("triangle-alert", "unsupportedTitle", "unsupported", () => [
      button(t("tryOnlineInstead"), { primary: true, href: up("live/") }), linkRow(t("otherWays"), VaruSite.home("#download"))]);
    return;
  }
  navigator.serviceWorker.register(up("sw.js"), { scope: ROOT.href }).catch(() => {});
  s.installed = await readInstalled();
  // Opened from the home screen with everything saved: straight to the app,
  // unless the app's Installed badge asked for this page (?manage).
  if (s.installed && standalone && !new URLSearchParams(location.search).has("manage")) {
    location.replace(up("app/"));
    return "left";
  }
  // The countries: those a link asks for (?region=, as from Varu online,
  // or ?regions=lv,ee), else those saved here, else the browser's
  // language's, else the first. Home is the first of them in the list.
  s.regions = (await fetchJSON(up("data/regions.json")))?.regions ?? null;
  const ids = s.regions?.map((r) => r.id) ?? [];
  const query = new URLSearchParams(location.search);
  const asked = (query.get("regions") ?? query.get("region") ?? "").split(",").filter((id) => ids.includes(id));
  const saved = (s.installed?.regions ?? []).filter((id) => ids.includes(id));
  const own = spoken.map((code) => s.regions?.find((r) => r.languages?.[0] === code)?.id);
  const first = asked.length ? asked : saved.length ? saved : [[...own, ids[0]].find((id) => ids.includes(id))].filter(Boolean);
  if (first.length) await chooseAll(first);
  const mine = s.installed && saved.length === s.installed.regions.length && await Promise.all(saved.map(listOf));
  if (mine && mine.every(Boolean)) s.installed = await readInstalled(mine);
  s.without = new Set(s.installed?.without ?? []);
  s.free = await readFree();
  s.persisted = await navigator.storage.persisted?.().catch(() => undefined);
  // From Settings (?manage with ?regions and ?without): the countries and parts it chose,
  // on the step that shows the size and starts the download.
  if (s.installed && query.has("manage") && query.has("without") && asked.length) {
    s.without = new Set(query.get("without").split(",").filter((id) => CHOICES.some((c) => c.id === id)));
    history.replaceState({ step: 1 }, "");
    history.pushState({ step: 2 }, "");
    go("setup", 2);
    return;
  }
  // Installed: what is saved, unless a link asked for other countries.
  if (s.installed && !(asked.length && asked.every((id) => s.chosen.includes(id)) && replacing())) {
    go("done");
    return;
  }
  start();
}

// ---------- actions ----------

// From what is saved: those countries, whichever were chosen last.
async function again(step) {
  s.fresh = false;
  if (s.installed?.regions.length) await chooseAll(s.installed.regions);
  history.replaceState({ step: 1 }, "");
  if (step === 2) history.pushState({ step: 2 }, "");
  go("setup", step);
}
async function update() {
  await chooseAll(s.installed.regions);
  s.without = new Set(s.installed.without ?? []);
  install();
}
async function openApp(event) {
  event.preventDefault();
  await takenOver;
  location.href = up("app/");
}
async function remove() {
  if (!confirm(t("removeConfirm"))) return;
  await (await navigator.storage.getDirectory()).removeEntry("drive", { recursive: true }).catch(() => {});
  (await navigator.serviceWorker.ready).active?.postMessage("reload");
  location.reload();
}
async function addApp() {
  await s.prompt?.prompt();
  s.prompt = null;
  render();
}
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  s.prompt = event;
  if (s.screen === "done") render();
});
main().then((left) => { if (!left) takenOver = takeOver(); });
