// What the three guide pages (ready.html, radio.html, plan.html) share: the
// page start-up, the guide's data for the chosen country, small drawing
// helpers and the transmitter each person picked on the radio page.
//
// Known limit: localStorage belongs to one origin (address and port). If the
// launcher ever starts on another port, the saved plan and picks are not seen
// there, so printing the plan is the backup.

import { applyStrings, currentLanguage, loadManifest, pick, pref, setPref, store, stored, t } from "./common.js";
import { initShell } from "./shell.js";
import { inlineError } from "./ui.js";

// Where the ticked supplies and the saved plan live in this browser.
export const SUPPLIES_KEY = "varu.supplies";
export const PLAN_KEY = "varu.plan";

export const $ = (id) => document.getElementById(id);

export const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

export const readJson = (key, fallback) => {
  try { return JSON.parse(stored(key) ?? "null") ?? fallback; } catch { return fallback; }
};

export const sourceLinks = (sources) => (sources ?? []).flatMap((s, i) => [
  ...(i ? [" · "] : []),
  el("a", { href: s.url, textContent: s.title || s.url, target: "_blank", rel: "noopener" }),
]);

/** Load the manifest, draw the shell and the strings. `titleKey` names the page; `localKey` the local bar's title. */
export async function startPage(titleKey, localKey = titleKey) {
  const manifest = await loadManifest();
  const lang = currentLanguage(manifest);
  applyStrings(lang);
  initShell(manifest, lang);
  document.title = t(lang, titleKey);
  for (const node of document.querySelectorAll(".local-title")) node.textContent = t(lang, localKey);
  return { manifest, lang };
}

// A missing file is an empty guide; a connection that fails is an error to show.
async function fetchJson(url) {
  const res = await fetch(url);
  if (res.status === 404) return {};
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

/**
 * The guide for the chosen country. A drive with several countries has one
 * guide per country (the first is home). `guides()` rejects when the file
 * cannot be fetched; the next call tries again.
 */
export function guideSource(manifest) {
  const regions = manifest.regions?.length > 1 ? manifest.regions : [];
  const saved = pref("guideRegion");
  const cache = new Map();
  const source = {
    regions,
    region: regions.length ? regions.find((r) => r.id === saved) ?? regions[0] : null,
    guides(region = source.region) {
      const key = region?.id ?? "";
      if (!cache.has(key)) {
        const url = region ? region.guides : "guides.json";
        const loading = url ? fetchJson(url) : Promise.resolve({});
        cache.set(key, loading);
        loading.catch(() => cache.delete(key));
      }
      return cache.get(key);
    },
  };
  return source;
}

/** The country switch (a segmented control) for a drive with several countries. */
export function countrySwitch(host, lang, source, onChange) {
  host.hidden = source.regions.length === 0;
  const show = () => {
    for (const button of host.children) button.setAttribute("aria-pressed", String(button.dataset.region === source.region.id));
  };
  // "Varu – Estonia" is named "Estonia" here.
  const shortName = (r) => pick(lang, r.name).replace(/^Varu\s*[–-]\s*/, "");
  host.replaceChildren(...source.regions.map((r) => {
    const button = el("button", { type: "button", textContent: shortName(r) });
    button.dataset.region = r.id;
    button.addEventListener("click", async () => {
      if (r === source.region) return;
      source.region = r;
      setPref("guideRegion", r.id);
      show();
      await onChange(r);
    });
    return button;
  }));
  if (source.region) show();
}

/** The neutral error with a way to try again (spec-states B7), in place of what failed to load. */
export function showLoadError(host, lang, retry) {
  host.hidden = false;
  host.replaceChildren(inlineError({
    title: t(lang, "guideLoadFailed"),
    reason: t(lang, "guideLoadReason"),
    action: { label: t(lang, "shareRetry"), onClick: retry },
  }));
}

// ---------- The radio transmitter each person picked ----------

const PICKS_KEY = "varu.radio";

export const mhz = (lang, f) => f.toLocaleString(lang, { minimumFractionDigits: 1 });

/** A station's transmitters: by county and name, or the areas in the order the source lists them. */
export function stationRows(station, lang) {
  const byName = (a, b) => a.localeCompare(b, lang);
  if (station.sites) {
    return [...station.sites].sort((a, b) => byName(a[1], b[1]) || byName(a[0], b[0]))
      .map(([site, county, mhzValue]) => ({ key: `${county}/${site}`, place: site, area: county, mhz: mhzValue }));
  }
  return (station.areas ?? []).map(([area, mhzValue]) => ({ key: area, place: area, area: "", mhz: mhzValue }));
}

const savedPicks = () => {
  const picks = readJson(PICKS_KEY, {});
  return picks && typeof picks === "object" && !Array.isArray(picks) ? picks : {};
};

/** The transmitter picked for a station, else the first one listed. */
export function pickedRow(station, rows) {
  return rows.find((row) => row.key === savedPicks()[station.name]) ?? rows[0];
}

export function savePick(station, row) {
  store(PICKS_KEY, JSON.stringify({ ...savedPicks(), [station.name]: row.key }));
}
