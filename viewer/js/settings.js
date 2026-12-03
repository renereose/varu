// Settings: language, appearance, and what Varu keeps on this device, in one
// place. Appearance is wired by shell.js (the [data-theme-set] buttons).
// The web app picks its countries and parts here and hands the choice to the
// installer, which does the download; Android and the desktop app have their
// own wizards, which the rows here open.

import { availableLanguages, formatBytes, loadStatus, pick, setLanguage, t } from "./common.js";
import { $, el, startPage } from "./guide-data.js";
import { icon } from "./icons.js";
import { formatDate } from "./shell.js";

const { manifest, lang } = await startPage("navSettings");
const status = await loadStatus();

// One row of an inset list. `action` is a link address, a function (a button) or nothing (plain text).
function row({ glyph, title, sub, value, action, external, chevron = true, extra }) {
  const link = typeof action === "string";
  const props = { className: "il-row" };
  if (link) props.href = action; else if (action) props.type = "button";
  if (external) Object.assign(props, { target: "_blank", rel: "noopener" });
  const node = el(link ? "a" : action ? "button" : "div", props,
    ...(glyph ? [el("span", { className: "il-icon" }, icon(glyph))] : []),
    el("div", { className: "il-body" },
      el("span", { className: "il-text" }, el("strong", { textContent: title }), ...(sub ? [el("span", { textContent: sub })] : [])),
      ...(value ? [el("span", { className: "il-value", textContent: value })] : []),
      ...(extra ? [extra] : []),
      ...(action && chevron ? [icon("chevron-right", "il-chevron")] : [])));
  if (typeof action === "function") node.addEventListener("click", action);
  return el("li", {}, node);
}

// A row with a check on the right: a choice among several (a language) or one of many (a country).
function pickRow(title, action, props = {}) {
  const item = row({ title, chevron: false, extra: icon("check", "set-check"), action });
  const button = item.firstChild;
  button.classList.add("set-pick");
  for (const [name, value] of Object.entries(props)) button.setAttribute(name, value);
  return item;
}

// ---------- Language ----------

// A language in its own name, capitalised as a menu shows it: "eesti" -> "Eesti".
const ownName = (code) => {
  const name = new Intl.DisplayNames([code], { type: "language" }).of(code);
  return name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
};
const offered = availableLanguages(manifest);
$("set-language").hidden = offered.length < 2;
$("language-list").replaceChildren(...offered.map((code) => {
  const item = pickRow(ownName(code), () => {
    if (code === lang) return;
    setLanguage(code);
    location.reload();
  }, { "aria-pressed": String(code === lang) });
  item.firstChild.lang = code;
  item.firstChild.classList.add("set-lang");
  return item;
}));

// ---------- Where Varu runs ----------

const web = document.querySelector("script[data-scope]")?.dataset; // sw.js adds it in the web app
const online = web && "live" in web;
const installed = web && !online; // the web app, with its files saved here
const bridge = window.VaruAndroid?.downloads ? () => window.VaruAndroid.downloads()
  : window.VaruDesktop?.manage ? () => window.VaruDesktop.manage() : null;
const manage = installed ? `${web.scope}?manage` : null;

const nameOf = (name) => pick(lang, name).replace(/^Varu\s*[–-]\s*/, "");
// A drive with several countries lists them in manifest.regions.
const driveCountries = (manifest.regions?.length > 1 ? manifest.regions.map((r) => r.name) : [manifest.name]).map(nameOf).filter(Boolean);
const build = /^(\d{4})(\d{2})(\d{2})$/.exec(manifest.map?.build ?? "");
const mapDate = build ? formatDate(lang, `${build[1]}-${build[2]}-${build[3]}T12:00`, "short") : "";

function fill(section, rows) {
  $(`${section}-list`).replaceChildren(...rows);
  $(`set-${section}`).hidden = rows.length === 0;
}

// ---------- Countries and what is included ----------

const PARTS = [
  { id: "map", key: "settingsMap", glyph: "map" },
  { id: "places", key: "settingsPlaces", glyph: "search", needs: "map" },
  { id: "roads", key: "settingsRoads", glyph: "navigation", needs: "map" },
];
// What is left out, with what needs a part that is left out (as the installer does).
const dependents = (set) => new Set([...set, ...PARTS.filter((p) => p.needs && set.has(p.needs)).map((p) => p.id)]);
const sameSet = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));

// What the installer saved: it keeps the state in the browser's file storage and its
// download.js worker reads it; asking the same worker here gives the same answer.
const savedState = () => new Promise((resolve) => {
  const worker = new Worker(`${web.scope}download.js`);
  const done = (data) => { worker.terminate(); resolve(data?.installed ? data : null); };
  worker.onmessage = ({ data }) => done(data);
  worker.onerror = () => done(null);
  worker.postMessage({ status: true, lists: null });
});

// Returns false when the countries cannot be listed (offline): the caller then offers the installer's page.
async function webChoices() {
  const [list, saved] = await Promise.all([
    fetch(`${web.scope}data/regions.json`).then((res) => res.json()).catch(() => null), savedState()]);
  const regions = (list?.regions ?? []).filter((r) => r.id);
  if (!saved || !regions.length) return false;
  const was = new Set(saved.regions);
  const wasParts = dependents(new Set(saved.without ?? []));
  const chosen = new Set(regions.map((r) => r.id).filter((id) => was.has(id)));
  const left = new Set(saved.without ?? []);
  const apply = $("apply");
  const toggles = [];

  const refresh = () => {
    for (const toggle of toggles) toggle();
    const parts = dependents(left);
    const ids = regions.map((r) => r.id).filter((id) => chosen.has(id));
    const changed = !sameSet(chosen, was) || !sameSet(parts, wasParts);
    // Only taking things away needs no download.
    const adds = ids.some((id) => !was.has(id)) || [...wasParts].some((id) => !parts.has(id));
    $("set-apply").hidden = !changed;
    apply.textContent = t(lang, adds ? "settingsDownload" : "settingsApply");
    apply.href = `${web.scope}install/?manage&regions=${ids.join(",")}&without=${[...left].join(",")}`;
  };

  $("countries-list").replaceChildren(...regions.map((region) => {
    const item = pickRow(pick(lang, region.name).replace(/^Varu\s*[–-]\s*/, ""), () => {
      // At least one country stays.
      if (chosen.has(region.id) && chosen.size === 1) return;
      if (chosen.has(region.id)) chosen.delete(region.id); else chosen.add(region.id);
      refresh();
    }, { role: "checkbox" });
    const button = item.firstChild;
    if (region.size) button.querySelector(".il-body").insertBefore(el("span", { className: "il-value", textContent: formatBytes(region.size) }), button.querySelector(".set-check"));
    toggles.push(() => {
      button.setAttribute("aria-checked", String(chosen.has(region.id)));
      button.setAttribute("aria-disabled", String(chosen.has(region.id) && chosen.size === 1));
    });
    return item;
  }));
  $("set-countries").hidden = false;

  $("include-list").replaceChildren(...PARTS.map((part) => {
    const item = row({ glyph: part.glyph, title: t(lang, part.key), chevron: false, extra: el("span", { className: "sw" }),
      action: () => {
        if (part.needs && left.has(part.needs)) return;
        if (left.has(part.id)) left.delete(part.id); else left.add(part.id);
        refresh();
      } });
    const button = item.firstChild;
    button.querySelector(".sw").setAttribute("aria-hidden", "true");
    button.classList.add("set-switch");
    button.setAttribute("role", "switch");
    const sub = el("span");
    button.querySelector(".il-text").append(sub);
    toggles.push(() => {
      const blocked = Boolean(part.needs && left.has(part.needs));
      const on = !left.has(part.id) && !blocked;
      button.setAttribute("aria-checked", String(on));
      button.setAttribute("aria-disabled", String(blocked));
      button.querySelector(".sw").setAttribute("aria-checked", String(on));
      sub.textContent = blocked ? t(lang, "settingsNeedsMap") : "";
      sub.hidden = !blocked;
    });
    return item;
  }));
  $("set-include").hidden = false;
  refresh();
  return true;
}

// Android and the desktop app: their own wizards choose; Settings shows the result and opens them.
// A drive: the same lists, read only.
const books = installed ? [] : await fetch("/api/library").then((res) => (res.ok ? res.json() : [])).catch(() => []);
const bookRows = books.map((b) => row({ glyph: "book-open", title: b.title, sub: b.description, value: formatBytes(b.size) }));

let webReady = false;
if (installed) webReady = await webChoices();
else if (!online) {
  fill("countries", bridge
    ? [row({ glyph: "map", title: driveCountries.join(", ") }), row({ glyph: "plus", title: t(lang, "settingsAddCountries"), action: bridge })]
    : driveCountries.map((name) => row({ glyph: "map", title: name })));
  fill("library", [...bookRows, ...(bridge ? [row({ glyph: "plus", title: t(lang, "settingsAddBooks"), action: bridge })] : [])]);
}
// The browser has no library for now; the installer says so too.
if (installed) fill("library", [row({ glyph: "book-open", title: t(lang, "library"), sub: t(lang, "settingsLibraryNote") })]);

// ---------- Varu on this device ----------

const rows = [];
if (online) {
  rows.push(row({ glyph: "wifi", title: t(lang, "localStatus") }),
    row({ glyph: "download", title: t(lang, "settingsInstall"), action: `${web.scope}?region=${encodeURIComponent(web.live)}` }));
} else {
  if (mapDate) rows.push(row({ glyph: "map", title: t(lang, "mapDataFrom").replace("{date}", mapDate) }));
  if (installed) {
    rows.push(row({ glyph: "refresh-cw", title: t(lang, "settingsCheck"), action: manage }),
      ...(webReady ? [] : [row({ glyph: "list-checks", title: t(lang, "settingsChange"), action: manage })]),
      row({ glyph: "trash-2", title: t(lang, "settingsRemove"), action: manage }));
  } else if (bridge) {
    rows.push(row({ glyph: "refresh-cw", title: t(lang, "downloads"), action: bridge }));
  }
}
$("device-list").replaceChildren(...rows);
$("device-list").closest("section").hidden = rows.length === 0;

// The browser may clear a web app's files when space is short, unless it has agreed to keep them.
if (installed && navigator.storage?.persisted) {
  const button = el("button", { type: "button", className: "btn", textContent: t(lang, "settingsKeep") });
  const sub = el("span");
  const item = row({ glyph: "shield", title: t(lang, "settingsStorage") });
  item.querySelector(".il-text").append(sub, button);
  const show = (kept) => {
    sub.textContent = t(lang, kept ? "settingsKept" : "settingsNotKept");
    button.hidden = kept;
  };
  button.addEventListener("click", async () => show(await navigator.storage.persist().catch(() => false)));
  show(await navigator.storage.persisted().catch(() => false));
  $("device-list").append(item);
  $("device-list").closest("section").hidden = false;
}

// ---------- About ----------

const built = manifest.built ? formatDate(lang, manifest.built, "short") : "";
const about = [];
if (status.version || built) {
  about.push(row({ glyph: "info", title: t(lang, "settingsVersion"), value: status.version ? `Varu ${status.version}` : "", sub: built && `${t(lang, "built")} ${built}` }));
}
about.push(row({ glyph: "file-text", title: t(lang, "licences"), action: "licenses/THIRD-PARTY.txt" }),
  row({ glyph: "code", title: t(lang, "settingsSource"), action: "https://github.com/renereose/varu", external: true }));
$("about-list").replaceChildren(...about);
