// Settings: language, appearance, and what Varu keeps on this device, in one
// place. Appearance is wired by shell.js (the [data-theme-set] buttons);
// installing, updating and removing belong to the installer or the app, so
// the rows here lead there and do not repeat its work.

import { availableLanguages, loadStatus, pick, setLanguage, t } from "./common.js";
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

// ---------- Language ----------

const offered = availableLanguages(manifest);
$("set-language").hidden = offered.length < 2;
$("language-list").replaceChildren(...offered.map((code) => {
  const item = row({ title: new Intl.DisplayNames([code], { type: "language" }).of(code), chevron: false,
    extra: icon("check", "set-check"), action: () => {
      if (code === lang) return;
      setLanguage(code);
      location.reload();
    } });
  const button = item.firstChild;
  button.lang = code;
  button.classList.add("set-lang");
  button.setAttribute("aria-pressed", String(code === lang));
  return item;
}));

// ---------- Varu on this device ----------

const web = document.querySelector("script[data-scope]")?.dataset; // sw.js adds it in the web app
const online = web && "live" in web;
const manage = web && !online ? `${web.scope}?manage` : null;
const list = $("device-list");

// "Estonia", or "Estonia, Latvia" on a drive with several countries.
const countries = (manifest.regions?.length > 1 ? manifest.regions.map((r) => r.name) : [manifest.name])
  .map((name) => pick(lang, name).replace(/^Varu\s*[–-]\s*/, "")).filter(Boolean).join(", ");
const build = /^(\d{4})(\d{2})(\d{2})$/.exec(manifest.map?.build ?? "");
const mapDate = build ? formatDate(lang, `${build[1]}-${build[2]}-${build[3]}T12:00`, "short") : "";

const rows = [];
if (online) {
  rows.push(row({ glyph: "wifi", title: t(lang, "localStatus") }),
    row({ glyph: "download", title: t(lang, "settingsInstall"), action: `${web.scope}?region=${encodeURIComponent(web.live)}` }));
} else {
  rows.push(row({ glyph: "map", title: countries || "Varu", sub: mapDate && t(lang, "mapDataFrom").replace("{date}", mapDate) }));
  if (manage) {
    rows.push(row({ glyph: "refresh-cw", title: t(lang, "settingsCheck"), action: manage }),
      row({ glyph: "list-checks", title: t(lang, "settingsChange"), action: manage }),
      row({ glyph: "trash-2", title: t(lang, "settingsRemove"), action: manage }));
  } else if (window.VaruAndroid?.downloads) {
    rows.push(row({ glyph: "refresh-cw", title: t(lang, "downloads"), action: () => window.VaruAndroid.downloads() }));
  } else if (window.VaruDesktop?.manage) {
    rows.push(row({ glyph: "refresh-cw", title: t(lang, "downloads"), action: () => window.VaruDesktop.manage() }));
  }
}
list.replaceChildren(...rows);

// The browser may clear a web app's files when space is short, unless it has agreed to keep them.
if (manage && navigator.storage?.persisted) {
  const button = el("button", { type: "button", className: "btn", textContent: t(lang, "settingsKeep") });
  const sub = el("span");
  const item = row({ glyph: "shield", title: t(lang, "settingsStorage"), extra: button });
  item.querySelector(".il-text").append(sub);
  item.querySelector(".il-body").classList.add("set-keep");
  const show = (kept) => {
    sub.textContent = t(lang, kept ? "settingsKept" : "settingsNotKept");
    button.hidden = kept;
  };
  button.addEventListener("click", async () => show(await navigator.storage.persist().catch(() => false)));
  show(await navigator.storage.persisted().catch(() => false));
  list.append(item);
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
