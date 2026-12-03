// The bars and footer every page shares: the global nav, the local bar, the
// phone's tab bar and the footer. Their markup is in each page; this fills in
// the region, the language, the appearance and the install badge.

import { availableLanguages, isDark, loadStatus, pick, pref, setLanguage, setPref, t } from "./common.js";
import { drawIcons, icon } from "./icons.js";

const THEMES = ["system", "light", "dark"];

// iOS Safari shows :active only when the page listens for a touch.
document.addEventListener("touchstart", () => {}, { passive: true });

/** Fill in the bars. `status` is /api/status, fetched here when not given. */
export async function initShell(manifest, lang, status) {
  drawIcons();
  // "Varu – Estonia" names the region "Estonia".
  const name = pick(lang, manifest.name);
  const region = name.replace(/^Varu\s*[–-]\s*/, "");
  const regionName = region === name ? "" : region;
  for (const el of document.querySelectorAll(".region, .local-title, #foot-region")) el.textContent = regionName;

  const offered = availableLanguages(manifest);
  // The footer shows the language names; Settings lists them too.
  const languages = (group, label) => group?.replaceChildren(...(offered.length < 2 ? [] : [
    ...offered.map((code) => {
      const button = Object.assign(document.createElement("button"), { type: "button", textContent: label(code) });
      button.lang = code;
      button.setAttribute("aria-pressed", String(code === lang));
      button.addEventListener("click", () => {
        setLanguage(code);
        location.reload();
      });
      return button;
    })]));
  const footLangs = document.getElementById("foot-langs");
  languages(footLangs, (code) => new Intl.DisplayNames([code], { type: "language" }).of(code));
  if (footLangs) footLangs.hidden = offered.length < 2;

  // Browser (the web app, Varu online) and Android: sharing is the desktop app's and a drive's.
  const web = document.querySelector("script[data-scope]")?.dataset; // sw.js adds it in the web app
  const noShare = Boolean(web) || Boolean(window.VaruAndroid);
  for (const link of document.querySelectorAll("[data-share]")) link.hidden = noShare;

  initTheme(lang);
  initBadge(lang);

  status ??= await loadStatus();
  for (const link of document.querySelectorAll('[data-needs="map"]')) link.hidden = !manifest.map;
  for (const link of document.querySelectorAll('[data-needs="library"]')) link.hidden = !status.library;
  initLocalBar(manifest, lang, status);
  initFooter(manifest, lang, status);
  return status;
}

export function formatDate(lang, value, month) {
  const d = new Date(value);
  // Day before month in English too, as in Estonia.
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(lang === "en" ? "en-GB" : lang, { day: "numeric", month, year: "numeric" });
}

// "Works offline · Map data from 24 Nov 2026"
function initLocalBar(manifest, lang, status) {
  const build = /^(\d{4})(\d{2})(\d{2})$/.exec(manifest.map?.build ?? "");
  const mapDate = build ? formatDate(lang, `${build[1]}-${build[2]}-${build[3]}T12:00`, "short") : "";
  const text = [t(lang, status.remote ? "localStatusRemote" : "localStatus"),
    mapDate && t(lang, "mapDataFrom").replace("{date}", mapDate)].filter(Boolean).join(" · ");
  for (const el of document.querySelectorAll(".local-status")) el.textContent = text;
}

// The photos ship with the app, so their credit does too.
const PHOTO_CREDIT = "Photos: Masood Aslami, Linus Belanger and SanDisk on Unsplash.";

function initFooter(manifest, lang, status) {
  const list = document.getElementById("attribution");
  if (list) {
    list.replaceChildren(...[...(manifest.attribution ?? []), PHOTO_CREDIT].map((line) =>
      Object.assign(document.createElement("li"), { textContent: line })));
  }
  const version = document.getElementById("version");
  if (version) {
    version.textContent = [status.version && `Varu ${status.version}`,
      manifest.built && `${t(lang, "built")} ${formatDate(lang, manifest.built, "short")}`].filter(Boolean).join(" · ");
  }
}

// The badge says what this copy of Varu is. Varu online: an Install button.
// Installed as an app (the web app, Android, the desktop app): Installed, and a
// tap leads to where it is updated, changed or removed. A drive opened in a
// browser, or another device's drive over Wi-Fi: Offline ready.
function initBadge(lang) {
  const badges = document.querySelectorAll(".offline-badge");
  const web = document.querySelector("script[data-scope]")?.dataset; // sw.js adds it in the web app
  // The slots: the local bar's and the footer's (the one a phone shows).
  const make = (action, label, tip, name, live = false) => {
    const link = typeof action === "string";
    for (const slot of badges) {
      const el = document.createElement(link ? "a" : "button");
      el.className = `${slot.className} install-badge${live ? " live" : ""}`;
      el.title = t(lang, tip);
      if (link) el.href = action; else { el.type = "button"; el.addEventListener("click", action); }
      el.append(icon(name), t(lang, label));
      slot.replaceWith(el);
    }
  };
  if (!badges.length) return;
  if (web && "live" in web) liveCountries(lang, web);
  if (web && "live" in web) make(`${web.scope}?region=${encodeURIComponent(web.live)}`, "installApp", "installApp", "download", true);
  else if (web) make(`${web.scope}?manage`, "installed", "manageInstall", "check");
  else if (window.VaruAndroid?.downloads) make(() => window.VaruAndroid.downloads(), "installed", "downloads", "check");
  else if (window.VaruDesktop?.manage) make(() => window.VaruDesktop.manage(), "installed", "downloads", "check");
}

// Varu online runs one country at a time: a switch to the others.
async function liveCountries(lang, web) {
  const list = await fetch(`${web.scope}data/regions.json`).then((res) => res.json()).catch(() => null);
  if (!list?.regions || list.regions.length < 2) return;
  const select = document.createElement("select");
  select.setAttribute("aria-label", t(lang, "guideCountry"));
  for (const r of list.regions) {
    select.append(new Option(pick(lang, r.name).replace(/^Varu\s*[–-]\s*/, ""), r.id, false, r.id === web.live));
  }
  select.autocomplete = "off";
  select.addEventListener("change", () => { location.href = `${web.scope}live/${select.value}/`; });
  // Back from another country, a phone's browser restores the page with the
  // menu still on that country, so choosing it again would change nothing.
  addEventListener("pageshow", () => { select.value = web.live; });
  // In place of the country's name beside "Varu": "Varu | Estonia ⌄".
  const brand = document.querySelector(".gnav .brand");
  if (!brand) return;
  const group = Object.assign(document.createElement("div"), { className: "brand-group" });
  const wrap = Object.assign(document.createElement("span"), { className: "live-country" });
  wrap.append(select, icon("chevron-down"));
  brand.querySelector(".region")?.remove(); // the menu names the country
  brand.replaceWith(group);
  group.append(brand, wrap);
}

// Appearance: System, Light or Dark. The footer has one button that goes
// round; Settings has a button for each. A "varu-theme" event tells the page
// when it changed.
function initTheme(lang) {
  const root = document.documentElement;
  const buttons = document.querySelectorAll("[data-theme-cycle]");
  const choices = document.querySelectorAll("[data-theme-set]");
  const show = () => {
    const chosen = root.dataset.theme ?? "system";
    const label = `${t(lang, "appearance")}: ${t(lang, `appearance_${chosen}`)}`;
    for (const button of buttons) {
      button.setAttribute("aria-label", label);
      const name = button.querySelector("[data-theme-name]");
      if (name) name.textContent = t(lang, `appearance_${chosen}`);
    }
    for (const button of choices) button.setAttribute("aria-pressed", String(button.dataset.themeSet === chosen));
    window.VaruAndroid?.bars?.(isDark()); // the phone's own bars match
  };
  const choose = (theme) => {
    const wasDark = isDark();
    setPref("theme", theme);
    if (theme === "light" || theme === "dark") root.dataset.theme = theme; else delete root.dataset.theme;
    show();
    if (isDark() !== wasDark) document.dispatchEvent(new Event("varu-theme"));
  };
  for (const button of buttons) {
    button.addEventListener("click", () => choose(THEMES[(THEMES.indexOf(root.dataset.theme ?? "system") + 1) % THEMES.length]));
  }
  for (const button of choices) button.addEventListener("click", () => choose(button.dataset.themeSet));
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (pref("theme") !== "light" && pref("theme") !== "dark") document.dispatchEvent(new Event("varu-theme"));
    show();
  });
  show();
}
