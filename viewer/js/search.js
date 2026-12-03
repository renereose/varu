// The map's search box: towns, streets and addresses from the launcher
// (/api/places), and the drive's own place layers (hospitals, water ...)
// matched here. Picking a result flies there and offers directions.

import * as maplibregl from "../vendor/maplibre-gl.mjs";
import { engineWaiting, onEngine, pick, preparingText, t } from "./common.js";
import { metres } from "./nearest.js";
import { formatDistance, pinElement } from "./route.js";

const LIMIT = 10;
const FROM_LAYERS = 3; // at most this many results from the place layers
const ZOOM = { area: 13, street: 16, address: 17, layer: 17 };

/** Words without accents or punctuation: "Pärnu mnt." -> "parnu mnt". */
const fold = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function setUpSearch(map, { manifest, lang, base, routing, geolocate }) {
  if (!manifest.places?.file) return; // a drive from before search
  const form = document.getElementById("search");
  const input = document.getElementById("search-input");
  const list = document.getElementById("search-results");
  const clearButton = document.getElementById("search-clear");
  const cancelButton = document.getElementById("search-cancel");
  const none = document.getElementById("search-none");
  const status = document.getElementById("search-status");
  const area = document.getElementById("map-area");
  form.hidden = false;
  input.placeholder = t(lang, "searchMapHint");
  input.setAttribute("aria-label", t(lang, "searchMap"));

  const marker = new maplibregl.Marker({ element: pinElement("is-result"), anchor: "bottom" });
  // Where you are, once known: results nearest to you first, each with how far it is.
  let here = null; // [lon, lat]
  const fix = (pos) => { here = [pos.coords.longitude, pos.coords.latitude]; };
  geolocate?.on("geolocate", fix);
  // A position that is already allowed needs no question: asked again as a search starts, in case you moved.
  const quietly = () => navigator.permissions?.query({ name: "geolocation" }).then((status) => {
    if (status.state === "granted") navigator.geolocation.getCurrentPosition(fix, () => {}, { maximumAge: 60000, timeout: 8000 });
  }).catch(() => {});
  quietly();
  input.addEventListener("focus", quietly);
  const layers = []; // the place layers' named points, loaded on first use
  let loading = null;
  let request = null;
  let timer = 0;
  let runs = 0;
  let shown = [];

  const ready = () => (loading ??= Promise.all((manifest.pois ?? []).map(async (poi) => {
    const data = await fetch(`${base}${poi.file}`).then((res) => res.json()).catch(() => null);
    for (const f of data?.features ?? []) {
      const name = f.properties?.[`name:${lang}`] || f.properties?.name;
      if (name && f.geometry?.type === "Point") {
        layers.push({ name, context: pick(lang, poi.label), kind: "layer", lngLat: f.geometry.coordinates, words: ` ${fold(name)}` });
      }
    }
  })));

  // The first look at the box loads the layers and the launcher's index,
  // so the first search does not wait for them.
  input.addEventListener("focus", () => {
    ready();
    fetch("api/places?q=").catch(() => {});
  }, { once: true });

  // On a phone the sheet opens up while searching; the clear button shows with a query.
  const syncBox = () => {
    clearButton.hidden = !input.value;
    const open = document.activeElement === input;
    cancelButton.hidden = !open;
    area.classList.toggle("is-searching", open);
  };
  input.addEventListener("focus", syncBox);
  input.addEventListener("input", () => {
    syncBox();
    clearTimeout(timer);
    timer = setTimeout(run, 150);
  });
  clearButton.addEventListener("click", () => {
    input.value = "";
    marker.remove();
    show([]);
    syncBox();
    input.focus();
  });
  cancelButton.addEventListener("click", () => {
    input.value = "";
    marker.remove();
    show([]);
    input.blur();
    syncBox();
  });
  input.addEventListener("blur", () => setTimeout(syncBox, 0));
  // map.html?search, from the start page's "Search for an address": the box is ready to type in.
  if (new URLSearchParams(location.search).has("search")) input.focus();
  // Pressing either button must not take the focus off the box before it is clicked.
  for (const button of [clearButton, cancelButton]) button.addEventListener("mousedown", (event) => event.preventDefault());

  // "Nothing found in Estonia", with the countries on this device.
  const names = (manifest.regions?.length > 1 ? manifest.regions.map((r) => r.name) : [manifest.name])
    .map((name) => pick(lang, name).replace(/^Varu\s*[–-]\s*/, "")).filter(Boolean);
  const countries = names.length > 1 ? `${names.slice(0, -1).join(", ")} ${t(lang, "listAnd")} ${names.at(-1)}` : names[0] ?? "";
  function showNone(q) {
    none.hidden = !q;
    area.classList.toggle("has-none", Boolean(q));
    if (!q) return;
    document.getElementById("search-none-title").textContent = t(lang, "searchNoneTitle").replace("{q}", q);
    document.getElementById("search-none-body").textContent = t(lang, "searchNoneBody").replace("{country}", countries);
  }

  async function run() {
    const seq = ++runs;
    const q = input.value.trim();
    request?.abort();
    if (!q) {
      marker.remove();
      return show([]);
    }
    showNone("");
    await ready();
    if (seq !== runs) return; // typing went on meanwhile
    const words = fold(q).split(" ").filter(Boolean);
    // Nearest to you; before your position is known, to the middle of the map.
    const [lng, lat] = here ?? map.getCenter().toArray();
    const c = { lng, lat };
    const away = ({ lngLat: [lon, lat] }) => ((lon - c.lng) * Math.cos((c.lat * Math.PI) / 180)) ** 2 + (lat - c.lat) ** 2;
    // Names that start with the first word, then shorter ones, then nearer ones.
    const rank = (p) => [p.words.startsWith(` ${words[0]}`) ? 0 : 1, p.name.length, away(p)];
    const local = layers.filter((p) => words.every((w) => p.words.includes(` ${w}`)))
      .map((p) => [rank(p), p]).sort(([a], [b]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
      .map(([, p]) => p).slice(0, FROM_LAYERS);
    const waiting = () => (engineWaiting() ? preparingText(lang, "searchPreparing") : t(lang, "searching"));
    show(local, waiting());
    // While the engine downloads, the wait says so, and follows its progress.
    const stopEngine = engineWaiting()
      ? onEngine(() => {
        if (seq === runs) show(local, waiting());
        if (seq !== runs || !engineWaiting()) stopEngine();
      })
      : () => {};
    request = new AbortController();
    try {
      const res = await fetch(`api/places?q=${encodeURIComponent(q)}&near=${c.lat.toFixed(5)},${c.lng.toFixed(5)}`,
        { signal: request.signal }).finally(stopEngine);
      const found = (res.ok ? await res.json() : []).map((r) => ({ ...r, lngLat: [r.lon, r.lat] }));
      // Towns first, then the drive's own places among the streets and addresses by distance.
      const areas = found.filter((r) => r.kind === "area");
      const rest = found.filter((r) => r.kind !== "area");
      for (const p of [...local].sort((a, b) => away(a) - away(b))) {
        const at = rest.findIndex((r) => away(r) > away(p));
        rest.splice(at < 0 ? rest.length : at, 0, p);
      }
      show([...areas, ...rest].slice(0, LIMIT));
    } catch (err) {
      if (err.name !== "AbortError") show(local);
    }
    // Only once the search has finished with nothing from the places or the drive.
    if (seq === runs && !shown.length) showNone(q);
  }

  // The row is for the eye; the status line says it to a screen reader.
  function waitRow(text) {
    const { loaded, total } = window.varuEngine ?? {};
    const bar = Object.assign(document.createElement("div"), { className: "sw-bar" });
    if (engineWaiting() && total > 0) bar.style.setProperty("--pct", `${Math.round((loaded / total) * 100)}%`);
    const line = Object.assign(document.createElement("div"), { className: "sw-line" });
    line.append(Object.assign(document.createElement("span"), { className: "spinner" }), Object.assign(document.createElement("span"), { textContent: text }));
    const row = Object.assign(document.createElement("li"), { className: "search-wait" });
    row.setAttribute("aria-hidden", "true");
    row.append(line, bar);
    return row;
  }

  function show(hits, searching = "") {
    shown = hits;
    if (hits.length || !searching) showNone("");
    list.replaceChildren(...hits.map((hit) => {
      const button = Object.assign(document.createElement("button"), { type: "button" });
      if (here && hit.lngLat) button.append(Object.assign(document.createElement("span"), { className: "dist", textContent: formatDistance(metres(here, hit.lngLat), lang) }));
      button.append(
        Object.assign(document.createElement("span"), { className: "name", textContent: hit.name }),
        Object.assign(document.createElement("span"), { className: "context", textContent: hit.context }),
      );
      button.addEventListener("click", () => choose(hit));
      const item = document.createElement("li");
      item.append(button);
      return item;
    }));
    // While the engine downloads, the wait shows under what the drive already found.
    const waiting = Boolean(searching) && (!hits.length || engineWaiting());
    if (waiting) list.append(waitRow(searching));
    // Said once when the wait starts, not on each keystroke or percent that redraws the row.
    const said = waiting ? t(lang, "searching") : "";
    if (status.textContent !== said) status.textContent = said;
    list.hidden = !list.children.length;
  }

  function choose(hit) {
    show([]);
    input.value = hit.name;
    input.blur(); // puts a phone's keyboard away
    syncBox();
    map.flyTo({ center: hit.lngLat, zoom: ZOOM[hit.kind] ?? 16 });
    const root = Object.assign(document.createElement("div"), { className: "poi-popup" });
    root.append(
      Object.assign(document.createElement("h3"), { textContent: hit.name }),
      Object.assign(document.createElement("p"), { textContent: hit.context }),
    );
    const popup = new maplibregl.Popup({ offset: 30 });
    const buttons = routing()?.buttons(hit.lngLat, () => popup.remove(), hit.name);
    if (buttons) root.append(buttons);
    marker.setLngLat(hit.lngLat).setPopup(popup.setDOMContent(root)).addTo(map);
    marker.togglePopup();
  }

  // Enter takes the first result for what is typed now, not for what the
  // list showed a keystroke ago.
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearTimeout(timer);
    const seq = runs + 1;
    await run();
    if (seq === runs && shown.length) choose(shown[0]);
  });
  // Up and down move through the results; Escape closes them.
  form.addEventListener("keydown", (event) => {
    const buttons = [...list.querySelectorAll("button")];
    const at = buttons.indexOf(document.activeElement);
    if (event.key === "Escape") {
      show([]);
      input.focus();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = at + (event.key === "ArrowDown" ? 1 : -1);
      (next < 0 ? input : buttons[Math.min(next, buttons.length - 1)])?.focus();
    }
  });
  map.on("click", () => show([]));
}
