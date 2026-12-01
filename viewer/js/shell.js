// The top bar and the tab bar every page shares: the drive's region, links
// to what is on it, the language and the theme.

import { availableLanguages, isDark, loadStatus, pick, pref, setLanguage, setPref, t } from "./common.js";
import { drawIcons, icon } from "./icons.js";

/** Fill in the bars. `status` is /api/status, fetched here when not given. */
export async function initShell(manifest, lang, status) {
  drawIcons();
  // "Varu – Estonia" names the region "Estonia".
  const name = pick(lang, manifest.name);
  const region = name.replace(/^Varu\s*[–-]\s*/, "");
  document.getElementById("region").textContent = region === name ? "" : region;

  const langs = document.getElementById("langs");
  const offered = availableLanguages(manifest);
  langs.replaceChildren(...(offered.length < 2 ? [] : offered.map((code) => {
    const button = Object.assign(document.createElement("button"), { type: "button", textContent: code });
    button.setAttribute("aria-pressed", String(code === lang));
    button.addEventListener("click", () => {
      setLanguage(code);
      location.reload();
    });
    return button;
  })));
  initTheme(lang);
  initBadge(lang);

  status ??= await loadStatus();
  for (const link of document.querySelectorAll('[data-needs="map"]')) link.hidden = !manifest.map;
  for (const link of document.querySelectorAll('[data-needs="library"]')) link.hidden = !status.library;
  return status;
}

// The badge says what this copy of Varu is. Varu online: an Install button.
// Installed as an app (the web app, Android, the desktop app): Installed, and a
// tap leads to where it is updated, changed or removed. A drive opened in a
// browser, or another device's drive over Wi-Fi: Offline ready.
function initBadge(lang) {
  const badge = document.querySelector(".offline-badge");
  const web = document.querySelector("script[data-scope]")?.dataset; // sw.js adds it in the web app
  const make = (action, label, tip, name, live = false) => {
    const link = typeof action === "string";
    const el = document.createElement(link ? "a" : "button");
    el.className = `offline-badge install-badge${live ? " live" : ""}`;
    el.title = t(lang, tip);
    if (link) el.href = action; else { el.type = "button"; el.addEventListener("click", action); }
    el.append(icon(name), t(lang, label));
    badge.replaceWith(el);
  };
  if (!badge) return;
  if (web && "live" in web) liveCountries(lang, web, badge);
  if (web && "live" in web) make(`${web.scope}?region=${encodeURIComponent(web.live)}`, "installApp", "installApp", "download", true);
  else if (web) make(`${web.scope}?manage`, "installed", "manageInstall", "check");
  else if (window.VaruAndroid?.downloads) make(() => window.VaruAndroid.downloads(), "installed", "downloads", "check");
  else if (window.VaruDesktop?.manage) make(() => window.VaruDesktop.manage(), "installed", "downloads", "check");
}

// Varu online runs one country at a time: a switch to the others.
async function liveCountries(lang, web, badge) {
  const list = await fetch(`${web.scope}data/regions.json`).then((res) => res.json()).catch(() => null);
  if (!list?.regions || list.regions.length < 2) return;
  const select = document.createElement("select");
  select.setAttribute("aria-label", t(lang, "guideCountry"));
  for (const r of list.regions) {
    select.append(new Option(pick(lang, r.name).replace(/^Varu\s*[–-]\s*/, ""), r.id, false, r.id === web.live));
  }
  select.addEventListener("change", () => { location.href = `${web.scope}live/${select.value}/`; });
  // In place of the country's name beside "Varu": "Varu | Estonia ⌄".
  const brand = document.querySelector(".topbar .brand");
  if (!brand) return;
  const group = Object.assign(document.createElement("div"), { className: "brand-group" });
  const wrap = Object.assign(document.createElement("span"), { className: "live-country" });
  wrap.append(select, icon("chevron-down"));
  brand.replaceWith(group);
  group.append(brand, wrap);
}

// System, Light or Dark on a wide screen; on a phone one button that flips
// to the other one. A "varu-theme" event tells the page when it changed.
function initTheme(lang) {
  const root = document.documentElement;
  const toggle = document.getElementById("theme-toggle");
  const show = () => {
    const chosen = root.dataset.theme ?? "system";
    for (const button of document.querySelectorAll("[data-theme-choice]")) {
      button.setAttribute("aria-pressed", String(button.dataset.themeChoice === chosen));
    }
    toggle.replaceChildren(icon(isDark() ? "sun" : "moon"));
    toggle.setAttribute("aria-label", t(lang, isDark() ? "toLight" : "toDark"));
    window.VaruAndroid?.bars?.(isDark()); // the phone's own bars match
  };
  const choose = (theme) => {
    const wasDark = isDark();
    setPref("theme", theme);
    if (theme === "light" || theme === "dark") root.dataset.theme = theme; else delete root.dataset.theme;
    show();
    if (isDark() !== wasDark) document.dispatchEvent(new Event("varu-theme"));
  };
  for (const button of document.querySelectorAll("[data-theme-choice]")) {
    button.addEventListener("click", () => choose(button.dataset.themeChoice));
  }
  toggle.addEventListener("click", () => choose(isDark() ? "light" : "dark"));
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (pref("theme") !== "light" && pref("theme") !== "dark") document.dispatchEvent(new Event("varu-theme"));
    show();
  });
  show();
}
