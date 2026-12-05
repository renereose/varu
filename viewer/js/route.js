// Directions on the drive's own road network (launcher /api/route).
//
// Destination: "Route here" from a right-click or long-press on the map, or
// from a place popup. Start: an explicit "Start here", else a GPS fix from
// the last 5 minutes (asked for when there is none), else the home the
// installer recorded. The place card in the panel shows where it stands.

import * as maplibregl from "../vendor/maplibre-gl.mjs";
import { engineWaiting, onEngine, preparingText, store, stored, t } from "./common.js";
import { icon } from "./icons.js";
import { setUpNavigation } from "./nav.js";
import { guessKind } from "./places.js";
import { phoneTop, sheetCover } from "./sheet.js";
import { clearToast, setBusy, setDisabled, showToast, tick } from "./ui.js";

const MODE_KEY = "varu.routeMode";
const GPS_MAX_AGE = 5 * 60 * 1000;
const LONG_PRESS_MS = 550;
const SNAP_NOTE_M = 30;
const ERRORS = ["startTooFar", "endTooFar", "notConnected", "noGraph", "otherCountry"];
// "Nearest" compares this many places, closest as the crow flies, by road.
const NEAREST_TRIES = 5;
const ALSO_NEARBY = 2;
const PIN_ROOM = 56; // a picked place's pin stands this far above its point
const LOCATE_MS = 8000;
// After a position that did not come (not one refused), wait this long before asking again.
const NO_FIX_RETRY_MS = 60 * 1000;
const SHELTERS = ["shelter", "shelter-helsinki"];

const $ = (id) => document.getElementById(id);

/** A map pin in the green of the brand; its look is in css/map.css. */
export function pinElement(className = "") {
  const pin = document.createElement("div");
  pin.className = `map-pin ${className}`.trim();
  pin.innerHTML = '<svg viewBox="0 0 24 32" aria-hidden="true"><path d="M12 0C5.4 0 0 5.4 0 12c0 9 12 20 12 20s12-11 12-20C24 5.4 18.6 0 12 0z"/><circle cx="12" cy="12" r="4.5"/></svg>';
  return pin;
}

// The layer's disc on the place card.
function pickedDisc(kind) {
  const disc = Object.assign(document.createElement("span"), { className: "disc" });
  disc.style.setProperty("--size", "30px");
  disc.style.background = kind.color;
  if (kind.glyph) disc.style.color = kind.glyph;
  disc.append(icon(kind.icon));
  return disc;
}

/** The marker of a picked place: its layer's disc, grown to a pin, with the name under it. */
function pickedPin(kind, name) {
  const pin = Object.assign(document.createElement("div"), { className: "sel-pin" });
  const disc = Object.assign(document.createElement("span"), { className: "sel-disc" });
  disc.style.background = kind.color;
  if (kind.glyph) disc.style.color = kind.glyph;
  disc.append(icon(kind.icon));
  pin.append(disc);
  if (name) pin.append(Object.assign(document.createElement("span"), { className: "sel-name", textContent: name }));
  return pin;
}

/** Returns { buttons(lngLat, done, name), select(place, about), nearest(places, about), dest(), close() }, or null without road data.
 *  `about` is { id, label, type, color, icon, count, all() }: the layer the place comes from. A saved place's
 *  adds { glyph, detail, edit(button) }: the node shown under the buttons and what Edit does.
 *  `saved` is { save(spec, opener), edit(place, opener), at(lngLat) } from saved.js.
 */
export function setUpRouting(map, { manifest, lang, geolocate, markers, saved }) {
  if (!manifest.routing?.file) return null;

  const panel = $("route-panel");
  const summary = $("route-summary");
  const notes = $("route-notes");
  const modeButtons = panel.querySelectorAll("[data-mode]");
  const startButton = $("route-start");
  const retryButton = $("route-retry");
  const allButton = $("route-all");
  const alsoBox = $("also");
  const alsoList = $("also-list");
  const saveButton = $("route-save");
  const editButton = $("route-edit");
  const detailBox = $("saved-detail");
  const area = $("map-area");
  const home = Number.isFinite(manifest.home?.lat) ? [manifest.home.lon, manifest.home.lat] : null;

  let mode = stored(MODE_KEY) === "car" ? "car" : "foot";
  let start = null; // explicit start, [lon, lat]
  let dest = null;
  let destName = null;
  let destAddress = null;
  let about = null; // the layer "Find nearest" picked from
  let ranked = []; // the places "Find nearest" compared, shortest first
  let durations = {}; // seconds by mode, for the route's destination
  let gps = null;
  let request = null;
  let current = null; // the route on the map, a GeoJSON Feature
  let noFix = null; // why the last position did not come: "locationOff" or "locationNoFix"
  let noFixAt = 0;
  let run = 0; // the latest update() or nearest(); an older one stops when it wakes
  let again = () => {}; // what "Try again" does
  const startMarker = new maplibregl.Marker({ element: pinElement(), anchor: "bottom" });
  const halo = Object.assign(document.createElement("div"), { className: "map-dest" });
  const haloMarker = new maplibregl.Marker({ element: halo });
  let pinMarker = null; // a place of a layer is marked by its own disc, any other point by the halo
  const unmarkDest = () => {
    pinMarker?.remove();
    pinMarker = null;
    markers.namedByPin(null);
    haloMarker.remove();
  };
  const markDest = () => {
    unmarkDest();
    // A saved place already has its own labelled pin: the halo marks it instead of a second name.
    if (about?.icon && !about.detail) {
      pinMarker = new maplibregl.Marker({ element: pickedPin(about, destName), anchor: "bottom" }).setLngLat(dest).addTo(map);
      markers.namedByPin(destName, dest);
    }
    else haloMarker.setLngLat(dest).addTo(map);
  };
  let opener = null; // what had the focus before the card, to give it back
  let focusName = false;

  geolocate.on("geolocate", (pos) => {
    gps = { at: Date.now(), lngLat: [pos.coords.longitude, pos.coords.latitude] };
    noFix = null;
  });
  // The location button, while it follows you, moves the map itself.
  let tracking = false;
  geolocate.on("trackuserlocationstart", () => { tracking = true; });
  geolocate.on("trackuserlocationend", () => { tracking = false; });

  // Under the basemap's labels, so street names stay readable. A new basemap
  // style (light or dark) drops it: draw it again.
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  function addLine() {
    if (map.getSource("route")) return;
    const beforeId = map.getStyle().layers.find((layer) => layer.type === "symbol")?.id;
    map.addSource("route", { type: "geojson", data: current ?? { type: "FeatureCollection", features: [] } });
    map.addLayer({
      id: "route-line", type: "line", source: "route",
      layout: { "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": css("--green-text"),
        "line-width": ["interpolate", ["linear"], ["zoom"], 8, 3.5, 16, 6],
        "line-dasharray": [0.1, 2],
      },
    }, beforeId);
  }
  addLine();
  map.on("style.load", addLine);

  const setLine = (feature) => map.getSource("route")?.setData(feature ?? { type: "FeatureCollection", features: [] });

  // ---------- The place card ----------

  const isShelter = () => SHELTERS.includes(about?.id);
  const eyebrow = () => (about ? about.type ?? about.label : t(lang, "routeTitle"));

  // What the card says: { title, text, summary, busy, loading, notes, route, retry, noModes, finding }.
  function paint(s = {}) {
    if (panel.hidden) {
      opener = document.activeElement === document.body ? null : document.activeElement;
      focusName = true;
    }
    panel.hidden = false;
    panel.classList.toggle("is-loading", Boolean(s.loading));
    $("place").toggleAttribute("aria-busy", Boolean(s.loading));
    $("route-kind").textContent = eyebrow();
    $("route-disc").replaceChildren(...(about?.icon && destName ? [pickedDisc(about)] : []));
    const title = s.title ?? destName ?? "";
    const name = $("route-name");
    name.textContent = title;
    name.hidden = !title;
    // Under the title: how long and how far, then the address.
    const meta = $("route-meta");
    meta.replaceChildren(...(s.text !== undefined ? [s.text] : []));
    if (s.route) {
      meta.append(Object.assign(document.createElement("span"), {
        className: "meta-route",
        textContent: `${s.text !== undefined ? " · " : ""}${formatDuration(s.route.duration)} · ${t(lang, mode === "car" ? "byCar" : "onFoot").replace("{d}", formatDistance(s.route.distance, lang))}`,
      }));
    }
    meta.hidden = !meta.textContent;
    const address = $("route-address");
    address.textContent = s.text === undefined ? destAddress ?? "" : "";
    address.hidden = !address.textContent;
    // The name takes the focus when the card opens, so a screen reader starts there.
    if (focusName && title && !s.loading) {
      focusName = false;
      name.focus({ preventScroll: true });
    }
    summary.textContent = s.summary ?? "";
    summary.classList.toggle("busy", Boolean(s.busy));
    summary.hidden = !s.summary;
    notes.replaceChildren(...(s.notes ?? []).map((line) => Object.assign(document.createElement("p"), { textContent: line })));
    panel.querySelector(".route-modes").hidden = Boolean(s.noModes || s.loading);
    // Directions: ready with a route, dimmed while a position or route is on its way.
    startButton.hidden = !(s.route || s.finding);
    setDisabled(startButton, !s.route);
    setBusy(startButton, Boolean(s.finding));
    startButton.parentElement.classList.toggle("has-route", Boolean(s.route));
    panel.classList.toggle("has-route", Boolean(s.route));
    retryButton.hidden = !s.retry;
    const all = about?.all && about.count > 1 ? about : null;
    allButton.hidden = !all || Boolean(s.loading);
    if (all) {
      // A phone has less room: "All 303" there, "All 303 shelters" on a wide screen.
      const n = all.count.toLocaleString(lang);
      allButton.replaceChildren(
        Object.assign(document.createElement("span"), { className: "wide", textContent: t(lang, isShelter() ? "allSheltersN" : "allN").replace("{n}", n) }),
        Object.assign(document.createElement("span"), { className: "narrow", textContent: t(lang, "allN").replace("{n}", n) }),
      );
    }
    // The others nearby, by road.
    alsoList.replaceChildren(...ranked.filter((r) => r.place.lngLat !== dest).slice(0, ALSO_NEARBY).map((r) => {
      const button = Object.assign(document.createElement("button"), { type: "button", className: "also-row" });
      const disc = Object.assign(document.createElement("span"), { className: "disc" });
      disc.style.background = about?.color ?? "";
      disc.append(icon(about?.icon ?? "pin"));
      button.append(disc,
        Object.assign(document.createElement("span"), { className: "also-name", textContent: r.place.name }),
        Object.assign(document.createElement("span"), { className: "also-dist num", textContent: formatDistance(r.length, lang) }));
      button.addEventListener("click", () => choose(r));
      const item = document.createElement("li");
      item.append(button);
      return item;
    }));
    alsoBox.hidden = !alsoList.children.length || Boolean(s.loading || s.retry || s.finding);
    showModes();
    detailBox.replaceChildren(...(about?.detail ? [about.detail] : []));
    detailBox.hidden = !about?.detail;
    syncSave();
  }

  // Save on any place that is not a saved place's own card; Saved (and Edit) once it is saved.
  function syncSave() {
    const known = dest ? saved.at(dest) : null;
    saveButton.hidden = !dest || Boolean(about?.edit);
    saveButton.classList.toggle("is-saved", Boolean(known));
    saveButton.querySelector("span").textContent = t(lang, known ? "spSaved" : "spSave");
    saveButton.setAttribute("aria-pressed", String(Boolean(known)));
    editButton.hidden = !about?.edit;
  }
  window.addEventListener("varu-places", () => { if (!panel.hidden) syncSave(); });

  // Both modes show their time once known, as in the design.
  function showModes() {
    for (const b of modeButtons) {
      const label = t(lang, b.dataset.mode === "car" ? "drive" : "walk");
      const seconds = durations[b.dataset.mode];
      b.firstElementChild.nextElementSibling.textContent = seconds ? formatDuration(seconds) : label;
      b.setAttribute("aria-label", seconds ? `${label}: ${formatDuration(seconds)}` : label);
      b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
    }
  }

  // Why a route could not be planned: a toast over the map, and the card offers another go.
  function fail(key) {
    paint({ retry: true, notes: [] });
    showToast(area, {
      title: t(lang, "routeErrorTitle"),
      reason: t(lang, ERRORS.includes(key) ? key : "noRoute"),
      closeLabel: t(lang, "close"),
      returnFocus: retryButton,
    });
  }

  // No position to start from: the card says why, in the design's words.
  function lost() {
    const allowed = noFix !== "locationNoFix";
    const app = Boolean(window.VaruAndroid);
    paint({
      title: t(lang, allowed ? "locNotAllowedTitle" : "locNotFoundTitle"),
      text: t(lang, allowed ? (app ? "locNotAllowedBodyApp" : "locNotAllowedBody") : "locNotFoundBody"),
      retry: true,
      noModes: true,
    });
  }

  // Asks for a position when a route needs one and none is fresh, so
  // directions work as soon as location is turned on, button or not.
  const fresh = () => gps && Date.now() - gps.at < GPS_MAX_AGE;
  const willAsk = () => !start && !fresh() && Boolean(navigator.geolocation)
    && !(noFix === "locationNoFix" && Date.now() - noFixAt < NO_FIX_RETRY_MS);
  function locate() {
    if (start || fresh()) return Promise.resolve();
    if (!navigator.geolocation) { noFix = "locationOff"; return Promise.resolve(); }
    if (!willAsk()) return Promise.resolve();
    return new Promise((resolve) => navigator.geolocation.getCurrentPosition((pos) => {
      gps = { at: Date.now(), lngLat: [pos.coords.longitude, pos.coords.latitude] };
      noFix = null;
      resolve();
    }, (err) => {
      noFix = err.code === 1 ? "locationOff" : "locationNoFix";
      noFixAt = Date.now();
      resolve();
    }, { enableHighAccuracy: true, timeout: LOCATE_MS, maximumAge: GPS_MAX_AGE }));
  }
  // Where the route starts, and why not from where you are.
  const fromNotes = (origin) => [
    ...(origin ? [t(lang, origin.key)] : []),
    ...(noFix && origin?.key !== "fromPoint" && origin?.key !== "fromGps" ? [t(lang, noFix)] : []),
  ];

  function from() {
    if (start) return { lngLat: start, key: "fromPoint" };
    if (fresh()) return { lngLat: gps.lngLat, key: "fromGps" };
    if (home) return { lngLat: home, key: "fromHome" };
    return null;
  }

  const routingText = () => (engineWaiting() ? preparingText(lang, "routePreparing") : t(lang, "routing"));

  const waitingCard = () => paint(willAsk()
    ? { title: t(lang, "findingYou"), text: t(lang, "waitingLocation"), finding: true, noModes: true }
    : { loading: !destName, summary: destName ? routingText() : "", busy: Boolean(destName), noModes: !destName });

  const point = ([lon, lat]) => `${lat.toFixed(6)},${lon.toFixed(6)}`;
  const routeUrl = (a, b, m) => `api/route?from=${point(a)}&to=${point(b)}&mode=${m}`;

  async function update() {
    const mine = ++run;
    again = update;
    request?.abort();
    setLine(null);
    current = null;
    durations = {};
    clearToast();
    if (!dest) {
      const origin = from();
      return paint({ summary: t(lang, "needDestination"), notes: origin ? [t(lang, origin.key)] : [], noModes: true });
    }
    waitingCard();
    await locate();
    if (mine !== run) return;
    const origin = from();
    if (!origin) return lost();
    const paintWaiting = () => paint({ summary: routingText(), busy: true, noModes: !destName });
    paintWaiting();
    // While the engine downloads, the wait says so, and follows its progress.
    const stopEngine = engineWaiting()
      ? onEngine(() => {
        if (mine === run) paintWaiting();
        if (mine !== run || !engineWaiting()) stopEngine();
      })
      : () => {};
    request = new AbortController();
    try {
      const res = await fetch(routeUrl(origin.lngLat, dest, mode), { signal: request.signal }).finally(stopEngine);
      const body = await res.json();
      if (!res.ok) return fail(body.error);
      setLine(body);
      current = body;
      const p = body.properties;
      durations = { [mode]: p.duration_s };
      if (nav.active()) return; // it says what is left itself
      const extra = fromNotes(origin);
      if (p.ferry) extra.push(t(lang, "routeFerry"));
      const snapped = Math.max(p.snap_from_m, p.snap_to_m);
      if (snapped > SNAP_NOTE_M) extra.push(t(lang, "snapNote").replace("{n}", formatDistance(snapped, lang)));
      paint({ route: { duration: p.duration_s, distance: p.distance_m }, notes: extra });
      fitRoute(body);
      // The other mode's time, for the design's two-way switch.
      const other = mode === "car" ? "foot" : "car";
      fetch(routeUrl(origin.lngLat, dest, other), { signal: request.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((b) => {
          if (!b || mine !== run) return;
          durations[other] = b.properties.duration_s;
          showModes();
        }, () => {});
    } catch (err) {
      if (err.name !== "AbortError" && mine === run) fail("noRoute");
    }
  }

  function fitRoute(feature) {
    const bounds = feature.geometry.coordinates.reduce((b, c) => b.extend(c), new maplibregl.LngLatBounds());
    const pad = 48;
    const sidebar = $("panel");
    // A wide screen: the panel floats over the map's left; a phone: the sheet over its foot.
    const phone = window.matchMedia("(max-width: 599px)").matches;
    const low = pad + sheetCover(sidebar);
    map.fitBounds(bounds, {
      padding: phone
        ? { top: phoneTop(map, PIN_ROOM, PIN_ROOM + 64, low), left: pad, right: pad, bottom: low }
        : { top: pad, left: pad + sidebar.offsetWidth + 16, right: pad + 60, bottom: pad },
      maxZoom: 16,
    });
  }

  function routeTo(lngLat, name = null, kind = null, address = null) {
    dest = lngLat;
    destName = name;
    destAddress = address;
    about = kind;
    markDest();
    update();
  }

  function choose(r) {
    ranked = ranked.filter((x) => x !== r);
    ranked.unshift(r);
    routeTo(r.place.lngLat, r.place.name, about, r.place.address);
  }

  function startFrom(lngLat) {
    start = lngLat;
    startMarker.setLngLat(start).addTo(map);
    update();
  }

  function clear() {
    run++;
    if (nav.active()) nav.stop();
    request?.abort();
    current = null;
    start = dest = destName = destAddress = about = null;
    ranked = [];
    durations = {};
    startMarker.remove();
    unmarkDest();
    setLine(null);
    clearToast();
    panel.hidden = true;
    $("place").removeAttribute("aria-busy");
    $("also").hidden = true;
    detailBox.replaceChildren();
    detailBox.hidden = true;
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    opener = null;
  }

  modeButtons.forEach((b) => b.addEventListener("click", () => {
    mode = b.dataset.mode;
    store(MODE_KEY, mode);
    showModes();
    if (dest) update();
  }));
  $("route-clear").addEventListener("click", clear);
  retryButton.addEventListener("click", () => {
    noFix = null;
    noFixAt = 0;
    again();
  });
  allButton.addEventListener("click", () => about?.all?.());
  editButton.addEventListener("click", () => about?.edit?.(editButton));
  saveButton.addEventListener("click", () => {
    if (!dest) return;
    const known = saved.at(dest);
    if (known) saved.edit(known, saveButton);
    else saved.save({ lngLat: dest, name: destName ?? "", address: destAddress ?? "", kind: guessKind(about?.id) }, saveButton);
  });

  const nav = setUpNavigation(map, {
    lang,
    mode: () => mode,
    route: () => current,
    destName: () => destName,
    here: () => (fresh() ? gps.lngLat : null),
    // Live directions steer the map; the location button would undo it.
    stopFollowing: () => { if (tracking) geolocate.trigger(); },
    reroute(lngLat) {
      gps = { at: Date.now(), lngLat };
      start = null;
      startMarker.remove();
      return update();
    },
    stopped: () => update(),
    formatDistance: (m) => formatDistance(m, lang),
    formatDuration,
    say: (text, extra = []) => paint({ summary: text, notes: extra, noModes: true }),
  });
  startButton.addEventListener("click", () => { tick(); nav.start(); });
  $("route-end").addEventListener("click", () => nav.stop());

  // name, when given, is shown with a route there.
  function buttons(lngLat, done, name = null) {
    const p = maplibregl.LngLat.convert(lngLat).toArray();
    const box = Object.assign(document.createElement("div"), { className: "route-buttons" });
    for (const [key, act, className] of [
      ["routeHere", () => routeTo(p, name), "btn btn-primary"],
      ["startHere", () => startFrom(p), "btn"],
      ["spSavePlace", () => saved.save({ lngLat: p, name: name ?? "", address: "", kind: "other" }, null), "btn"],
    ]) {
      const button = Object.assign(document.createElement("button"), { type: "button", className, textContent: t(lang, key) });
      button.addEventListener("click", () => { done?.(); act(); });
      box.append(button);
    }
    return box;
  }

  // One small menu at a time: right-click, long-press, or the keyboard menu key at the map centre.
  // Lifting the finger after a long press sends a click, which must not close the menu.
  let menu = null;
  let touchDown = false;
  let keepMenu = false;
  function openMenu(lngLat) {
    menu?.remove();
    keepMenu = touchDown;
    menu = new maplibregl.Popup({ offset: 6, closeOnClick: false }).setLngLat(lngLat);
    menu.setDOMContent(buttons(lngLat, () => menu.remove())).addTo(map);
    menu.getElement().querySelector("button")?.focus();
  }
  map.on("contextmenu", (event) => openMenu(event.lngLat));
  map.on("click", () => {
    if (keepMenu) keepMenu = false;
    else menu?.remove();
  });

  const canvas = map.getCanvasContainer();
  let timer = 0;
  const cancel = () => { touchDown = false; clearTimeout(timer); };
  canvas.addEventListener("touchstart", (event) => {
    cancel();
    keepMenu = false;
    touchDown = event.touches.length === 1;
    if (!touchDown) return;
    const rect = canvas.getBoundingClientRect();
    const touch = event.touches[0];
    timer = setTimeout(() => openMenu(map.unproject([touch.clientX - rect.left, touch.clientY - rect.top])), LONG_PRESS_MS);
  }, { passive: true });
  canvas.addEventListener("touchend", cancel, { passive: true });
  canvas.addEventListener("touchcancel", cancel, { passive: true });
  map.on("movestart", cancel);
  canvas.addEventListener("keydown", (event) => {
    if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
      event.preventDefault();
      openMenu(map.getCenter());
    }
  });

  // The closest of places ([{ lngLat, name, address }]) by road: the few nearest
  // as the crow flies are routed, and the shortest wins (a river or a bay can
  // make the nearest-looking one far). The next ones are offered as "Also nearby".
  async function nearest(places, kind = null) {
    again = () => nearest(places, kind);
    // The old destination goes, so nothing later routes there under this heading.
    request?.abort();
    dest = current = null;
    unmarkDest();
    setLine(null);
    clearToast();
    about = kind;
    destName = destAddress = null;
    ranked = [];
    durations = {};
    const mine = ++run;
    if (!places.length) return fail("noRoute");
    waitingCard();
    await locate();
    if (mine !== run) return;
    const origin = from();
    if (!origin) return lost();
    const [x, y] = origin.lngLat;
    const k = Math.cos((y * Math.PI) / 180);
    // Flat-earth distance, fine for ranking within a country.
    const crow = ({ lngLat: [lon, lat] }) => ((lon - x) * k) ** 2 + (lat - y) ** 2;
    const near = [...places].sort((a, b) => crow(a) - crow(b)).slice(0, NEAREST_TRIES);
    const lengths = await Promise.all(near.map((p) =>
      fetch(routeUrl(origin.lngLat, p.lngLat, mode))
        .then((res) => (res.ok ? res.json() : null))
        .then((body) => body?.properties?.distance_m ?? Infinity, () => Infinity)));
    if (mine !== run) return;
    ranked = near.map((place, i) => ({ place, length: lengths[i] }))
      .filter((r) => Number.isFinite(r.length)).sort((a, b) => a.length - b.length);
    const best = ranked[0]?.place ?? near[0];
    routeTo(best.lngLat, best.name, kind, best.address);
  }

  // A place picked on the map or in the nearest list: its card, with the way there.
  const select = (place, kind) => routeTo(place.lngLat, place.name, kind, place.address);

  return { buttons, select, nearest, dest: () => dest, close: clear };
}

export function formatDistance(metres, lang) {
  const km = metres >= 1000;
  return new Intl.NumberFormat(lang, {
    style: "unit", unit: km ? "kilometer" : "meter", maximumFractionDigits: km && metres < 10000 ? 1 : 0,
  }).format(km ? metres / 1000 : Math.round(metres)).replace(/[ \u202f]/g, "\u00a0");
}

export function formatDuration(seconds) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const h = Math.floor(minutes / 60);
  return h ? `${h} h ${minutes % 60} min` : `${minutes} min`;
}
