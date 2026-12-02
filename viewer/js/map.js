import * as maplibregl from "../vendor/maplibre-gl.mjs";
import {
  applyStrings, currentLanguage, isDark, loadManifest, pick, store, stored, t,
} from "./common.js";
import { initShell } from "./shell.js";
import { icon } from "./icons.js";
import { layersFor } from "./mapstyle.js";
import { pinElement, setUpRouting } from "./route.js";
import { setUpSearch } from "./search.js";
import { createSwitch, inlineError } from "./ui.js";

const SOURCE = "basemap";
const POI_STATE_KEY = "varu.pois";
const LABEL_FONT = ["Noto Sans Medium"];
const OVERVIEW_ZOOM = 12; // matches overviewZoom in installer/pmtiles.go
// Each layer's icon, by its id in the region file.
const POI_ICONS = {
  shelter: "shield", "shelter-osm": "shield", "shelter-helsinki": "shield", hospital: "hospital", pharmacy: "pill", water: "droplet", spring: "droplets",
  clinic: "stethoscope", fuel: "fuel", food: "shopping-basket", police: "badge", rescue: "flame", border: "flag",
};
// "Find nearest" always offers these, and any other layer that is switched on.
const NEAREST_ALWAYS = ["shelter", "hospital", "water", "pharmacy"];
// The colour token of each layer's disc and marker; they have lifted values in dark.
const DISC = {
  shelter: "--disc-shelter", "shelter-helsinki": "--disc-shelter", hospital: "--disc-hospital", pharmacy: "--disc-pharmacy",
  water: "--disc-water", fuel: "--disc-fuel", food: "--disc-grocery", police: "--disc-police", rescue: "--disc-rescue",
};
const SHELTERS = ["shelter", "shelter-helsinki"];
const SHOWN_LAYERS = 8; // a wide screen lists this many layers until "Show all"
const SLOW_MS = 400; // loading shows its status only if it takes longer than this

const $ = (id) => document.getElementById(id);
const manifest = await loadManifest();
const lang = currentLanguage(manifest);
applyStrings(lang);
initShell(manifest, lang);

const message = $("map-message");
function showMessage(key) {
  message.textContent = t(lang, key);
  message.hidden = false;
}

// Absolute URLs: MapLibre resolves sprites and glyphs in a worker, where
// relative paths have no page to be relative to.
const base = new URL("./", document.baseURI).href;
let routing = null; // Route here / Start here, when the drive has road data

// A layer's colour as CSS (for the page) and as a value (for the map, which cannot read variables).
const poiCss = (poi) => (DISC[poi.id] ? `var(${DISC[poi.id]})` : poi.color);
const poiColor = (poi) => (DISC[poi.id]
  ? getComputedStyle(document.documentElement).getPropertyValue(DISC[poi.id]).trim() || poi.color : poi.color);
const cssValue = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

// The phone's layers button: it opens the full list of layers in the sheet.
class LayersControl {
  onAdd() {
    const area = $("map-area");
    this.container = Object.assign(document.createElement("div"), { className: "maplibregl-ctrl maplibregl-ctrl-group map-layers-ctrl" });
    const button = Object.assign(document.createElement("button"), { type: "button" });
    button.title = t(lang, "mapLayers");
    button.setAttribute("aria-label", button.title);
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-controls", "layers");
    button.append(icon("layers"));
    button.addEventListener("click", () => {
      const open = area.classList.toggle("layers-open");
      button.setAttribute("aria-expanded", String(open));
    });
    this.container.append(button);
    return this.container;
  }

  onRemove() {
    this.container.remove();
  }
}

// Before the map is ready, "Find nearest" shows its heading over placeholders.
const wantedId = new URLSearchParams(location.search).get("nearest");
const wantedPoi = (manifest.pois ?? []).find((poi) => poi.id === wantedId);
if (wantedPoi && manifest.map?.file) {
  const label = pick(lang, wantedPoi.label) || wantedPoi.id;
  $("route-kind").textContent = SHELTERS.includes(wantedPoi.id) ? t(lang, "nearestShelter") : t(lang, "readyNearest").replace("{name}", label);
  $("route-panel").hidden = false;
  $("route-panel").classList.add("is-loading");
  $("place").setAttribute("aria-busy", "true");
}

if (!manifest.map?.file) {
  showMessage("noMap");
} else {
  startMap(manifest.map);
}

function startMap(mapInfo) {
  // `pmtiles` is a global from vendor/pmtiles.js, loaded by map.html.
  const protocol = new globalThis.pmtiles.Protocol();
  maplibregl.addProtocol("pmtiles", protocol.tile);
  // MapLibre loads GeoJSON in its own worker, whose requests WebKit sends
  // past the web app's service worker. "page://" has the page fetch it.
  maplibregl.addProtocol("page", async ({ url }, abort) => {
    const res = await fetch(url.replace("page://", base), { signal: abort.signal });
    if (!res.ok) throw new Error(`${res.status} for ${url}`);
    return { data: await res.json() };
  });

  const sources = {
    [SOURCE]: {
      type: "vector",
      url: `pmtiles://${base}${mapInfo.file}`,
      attribution: "© OpenStreetMap contributors · Protomaps",
    },
  };

  // The basemap in light or dark: its colours are the design's, not an invert.
  function buildStyle(dark) {
    let layers = layersFor(SOURCE, dark, { lang });

    // Several countries' maps, a file each (the web app keeps them so): a
    // source each, the others drawn first and the home country's (file) over
    // them, so its tiles win where the countries' areas overlap. All the
    // labels come above all the maps, the home country's placed first.
    const others = (mapInfo.files ?? []).filter((file) => file !== mapInfo.file);
    if (others.length) {
      const stacks = [...others.map((file, i) => {
        const source = `${SOURCE}-${i + 1}`;
        sources[source] = { type: "vector", url: `pmtiles://${base}${file}` };
        return source;
      }), SOURCE];
      const named = (source, list) => (source === SOURCE ? list : list.map((layer) => ({ ...layer, id: `${source}-${layer.id}` })));
      const ground = stacks.flatMap((source) => named(source, layersFor(source, dark)))
        .filter((layer) => layer.type !== "background");
      const labels = stacks.flatMap((source) => named(source, layersFor(source, dark, { lang, labelsOnly: true })));
      layers = [...layers.filter((layer) => layer.type === "background"), ...ground, ...labels];
    }

    // A map cut around home has street detail only near home; elsewhere it
    // stops at OVERVIEW_ZOOM. Draw that overview, stretched, underneath, so
    // zooming in outside the radius shows roads instead of a blank map.
    if (Number.isFinite(manifest.home?.radius_km)) {
      sources.overview = { type: "vector", tiles: [`pmtiles://${base}${mapInfo.file}/{z}/{x}/{y}`], maxzoom: OVERVIEW_ZOOM };
      const overview = layersFor("overview", dark, { lang })
        .filter((layer) => layer.type !== "symbol" && layer.type !== "background")
        .map((layer) => ({ ...layer, id: `overview-${layer.id}`, minzoom: OVERVIEW_ZOOM + 1 }));
      const background = layers.filter((layer) => layer.type === "background");
      layers = [...background, ...overview, ...layers.filter((layer) => layer.type !== "background")];
    }

    return {
      version: 8,
      glyphs: `${base}assets/fonts/{fontstack}/{range}.pbf`,
      sprite: `${base}assets/sprites/v4/${dark ? "dark" : "light"}`,
      sources,
      layers,
    };
  }

  const map = new maplibregl.Map({
    container: "map",
    style: buildStyle(isDark()),
    center: mapInfo.center ?? [0, 0],
    zoom: mapInfo.zoom ?? 6,
    maxZoom: 19,
    maxBounds: mapInfo.bounds ? padBounds(mapInfo.bounds, 1.5) : undefined,
    hash: true,
    attributionControl: false,
    locale: {
      "GeolocateControl.FindMyLocation": t(lang, "findMyLocation"),
      "GeolocateControl.LocationNotAvailable": t(lang, "locationUnavailable"),
    },
  });
  // The fine print the design shows: how old the offline map is, and where it comes from.
  const build = /^(\d{4})(\d{2})(\d{2})$/.exec(mapInfo.build ?? "");
  const built = build && new Date(`${build[1]}-${build[2]}-${build[3]}T12:00`)
    .toLocaleDateString(lang === "en" ? "en-GB" : lang, { day: "numeric", month: "short", year: "numeric" });
  map.addControl(new maplibregl.AttributionControl({
    compact: false,
    customAttribution: built ? [t(lang, "mapOfflineFrom").replace("{date}", built)] : [],
  }), "bottom-right");

  // A new colour scheme: the other basemap, in the same place. The page's own
  // layers (route, places) draw themselves again when the style is ready.
  map.on("style.load", () => { styleReady = true; });
  document.addEventListener("varu-theme", () => {
    styleReady = false;
    map.setStyle(buildStyle(isDark()), { diff: false });
  });

  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  map.addControl(new LayersControl(), "top-right");
  // Your position. A phone's GPS works offline; a laptop usually locates itself
  // online. Browsers allow it only on localhost, not on a drive shared with -lan.
  const geolocate = new maplibregl.GeolocateControl({
    positionOptions: { enableHighAccuracy: true },
    trackUserLocation: true,
  });
  map.addControl(geolocate, "top-right");
  // Remembered so a delayed ?nearest does not switch tracking off by pressing the button again.
  geolocate.on("trackuserlocationstart", () => { tracking = true; });
  geolocate.on("trackuserlocationend", () => { tracking = false; });
  reviveLocate(map);
  map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");

  let failed = false;
  map.on("error", (event) => {
    console.error(event.error ?? event);
    // Only a basemap that never loads deserves a message; a missing glyph
    // range or a single bad tile does not.
    if (!failed && !map.isStyleLoaded() && event.sourceId === SOURCE) {
      failed = true;
      showLoadError();
    }
  });

  // The installer records the family's home; mark it so "nearest" is obvious.
  if (Number.isFinite(manifest.home?.lon) && Number.isFinite(manifest.home?.lat)) {
    new maplibregl.Marker({ element: pinElement(), anchor: "bottom" }).setLngLat([manifest.home.lon, manifest.home.lat]).addTo(map);
  }
  const status = setUpStatus(map);
  // The search box and the layers list are there at once (they come from the
  // manifest); routing waits for the style.
  const places = setUpPois(map, geolocate);
  setUpSearch(map, { manifest, lang, base, routing: () => routing });
  map.on("load", () => {
    routing = setUpRouting(map, { manifest, lang, geolocate });
    places.ready();
    status.tilesDone();
  });
  setUpSheet();

  // Handy when poking at the map from the browser console.
  window.varuMap = map;
}

function padBounds([west, south, east, north], degrees) {
  return [
    [Math.max(-180, west - degrees), Math.max(-85, south - degrees)],
    [Math.min(180, east + degrees), Math.min(85, north + degrees)],
  ];
}

// The basemap could not load: the place card says so, with another go.
function showLoadError() {
  $("route-panel").hidden = true;
  $("route-panel").classList.remove("is-loading");
  $("place").removeAttribute("aria-busy");
  $("place").prepend(inlineError({
    title: t(lang, "mapError"),
    action: { label: t(lang, "shareRetry"), onClick: () => location.reload() },
  }));
  $("map-status").hidden = true;
}

// ---------- Loading: a calm status, only if it takes a while ----------

function setUpStatus(map) {
  const chip = $("map-status");
  const label = $("ms-label");
  const note = $("ms-note");
  const fill = $("ms-fill");
  let requested = 0;
  let loaded = 0;
  let phase = "tiles";
  let done = false;
  const draw = () => {
    label.textContent = t(lang, phase === "tiles" ? "mapLoading" : "mapLoadingShelters");
    note.textContent = phase === "tiles" ? t(lang, "mapLoadingNote") : "";
    fill.style.width = `${Math.round((phase === "tiles" ? (requested ? Math.min(loaded / requested, 0.95) : 0.05) : 0.97) * 100)}%`;
  };
  const finish = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    chip.classList.add("is-leaving");
    setTimeout(() => { chip.hidden = true; }, 200);
  };
  const timer = setTimeout(() => {
    if (done) return;
    draw();
    chip.hidden = false;
  }, SLOW_MS);
  map.on("sourcedataloading", (event) => { if (event.tile && event.sourceId?.startsWith(SOURCE)) { requested++; draw(); } });
  map.on("sourcedata", (event) => { if (event.tile && event.sourceId?.startsWith(SOURCE)) { loaded++; draw(); } });
  // Once the map is idle, with its places drawn, there is nothing left to wait for.
  map.on("idle", () => { if (phase === "shelters") finish(); });
  return {
    // The first draw is done; the layers of places come next.
    tilesDone() {
      phase = "shelters";
      draw();
      if (map.loaded()) finish();
    },
  };
}

// ---------- Places (hospitals, pharmacies, ...) ----------

let tracking = false;

function setUpPois(map, geolocate) {
  const list = $("layer-list");
  const pois = manifest.pois ?? [];
  if (pois.length === 0) {
    list.append(Object.assign(document.createElement("li"), {
      className: "empty", textContent: t(lang, "noLayers"),
    }));
    return { ready() {} };
  }

  let saved = null;
  try { saved = JSON.parse(stored(POI_STATE_KEY) ?? "null"); } catch { /* ignore */ }
  // Saved ids can name layers of another drive on the same address.
  const enabled = new Set((Array.isArray(saved) ? saved : pois.filter((p) => p.default).map((p) => p.id))
    .filter((id) => pois.some((p) => p.id === id)));

  // A region without a national shelter list (Finland) says so instead of offering "nearest".
  const noShelterList = !pois.some((p) => p.id === "shelter") && pois.some((p) => p.id === "shelter-helsinki" || p.id === "shelter-osm");
  $("finland").hidden = !noShelterList;

  const dataOf = (row) => fetch(`${base}${row.poi.file}`).then((res) => res.json()).catch(() => null);
  const features = (data) => (data?.features ?? []).filter((f) => f.geometry?.type === "Point");

  // The whole layer, zoomed to fit: the card's "All 303 shelters".
  async function showAll(row) {
    setEnabled(row, true);
    const bounds = new maplibregl.LngLatBounds();
    for (const f of features(await dataOf(row))) bounds.extend(f.geometry.coordinates);
    if (bounds.isEmpty()) return;
    const wide = window.matchMedia("(min-width: 600px)").matches;
    const panel = $("panel");
    map.fitBounds(bounds, {
      padding: wide ? { top: 60, bottom: 60, right: 100, left: panel.offsetWidth + 76 } : { top: 80, left: 40, right: 40, bottom: panel.offsetHeight + 40 },
      maxZoom: 15, duration: 400,
    });
  }

  const showNearest = async (row) => {
    setEnabled(row, true);
    const data = await dataOf(row);
    const address = (p) => [[p?.["addr:street"], p?.["addr:housenumber"]].filter(Boolean).join(" "), p?.["addr:city"]].filter(Boolean).join(", ");
    routing.nearest(features(data).map((f) => ({
      lngLat: f.geometry.coordinates,
      name: f.properties?.[`name:${lang}`] || f.properties?.name || row.label,
      address: address(f.properties),
    })), {
      id: row.poi.id, label: row.label, color: poiCss(row.poi), icon: POI_ICONS[row.poi.id],
      count: data?.features?.length ?? row.poi.count ?? 0, all: () => showAll(row),
    });
  };

  const rows = new Map();
  const hideAll = $("layers-hide");
  const nearestChips = $("nearest-chips");
  const layerChips = $("layer-chips");
  const shortLabel = (poi, label) => {
    const key = `mapShort_${poi.id}`;
    const short = t(lang, key);
    return short === key ? label : short;
  };

  // The one place a layer is turned on or off: the switch, the chip, the map and what is remembered.
  function setEnabled(row, on) {
    if (on === enabled.has(row.poi.id)) return;
    if (on) enabled.add(row.poi.id); else enabled.delete(row.poi.id);
    setPoiVisible(map, row.poi, on);
    store(POI_STATE_KEY, JSON.stringify([...enabled]));
    row.toggle.setChecked(on);
    row.chip.setAttribute("aria-pressed", String(on));
    refresh();
  }

  const refresh = () => {
    hideAll.hidden = enabled.size === 0;
    if (!routing) return;
    nearestChips.replaceChildren(...[...rows.values()]
      .filter((row) => NEAREST_ALWAYS.includes(row.poi.id) || enabled.has(row.poi.id))
      .map((row) => {
        const chip = Object.assign(document.createElement("button"), { type: "button", className: "map-chip" });
        chip.style.setProperty("--poi", poiCss(row.poi));
        chip.setAttribute("aria-label", `${t(lang, "nearest")}: ${row.label}`);
        chip.append(disc(row.poi, 20), shortLabel(row.poi, row.label));
        chip.addEventListener("click", () => showNearest(row));
        return chip;
      }));
    $("nearest-box").hidden = nearestChips.children.length === 0 || noShelterList;
  };

  for (const poi of pois) {
    const label = pick(lang, poi.label) || poi.id;
    const volunteers = poi.id === "shelter-osm";
    const toggle = createSwitch({
      label, checked: enabled.has(poi.id), onChange: (on) => setEnabled(rows.get(poi.id), on),
    });
    const text = Object.assign(document.createElement("span"), { className: "layer-text" });
    text.append(Object.assign(document.createElement("span"), { className: "layer-name", textContent: label }));
    if (volunteers) text.append(Object.assign(document.createElement("small"), { textContent: t(lang, "finVolunteerNote") }));
    const item = Object.assign(document.createElement("li"), { className: "layer-row" });
    item.append(disc(poi, 22), text);
    if (!volunteers && poi.count != null) {
      item.append(Object.assign(document.createElement("span"), { className: "layer-count num", textContent: poi.count.toLocaleString(lang) }));
    }
    item.append(toggle);
    list.append(item);

    // The same layer as a chip, for a phone's sheet.
    const chip = Object.assign(document.createElement("button"), { type: "button", className: "map-chip" });
    chip.style.setProperty("--poi", poiCss(poi));
    chip.setAttribute("aria-pressed", String(enabled.has(poi.id)));
    chip.setAttribute("aria-label", label);
    chip.append(disc(poi, 20), shortLabel(poi, label));
    chip.addEventListener("click", () => setEnabled(rows.get(poi.id), !enabled.has(poi.id)));
    layerChips.append(chip);

    rows.set(poi.id, { poi, toggle, chip, label });
  }
  // The places that are on draw themselves when the style is ready, and again
  // whenever a new basemap style (light or dark) drops them.
  map.on("style.load", () => {
    for (const row of rows.values()) if (enabled.has(row.poi.id)) setPoiVisible(map, row.poi, true);
  });
  hideAll.addEventListener("click", () => {
    for (const row of rows.values()) setEnabled(row, false);
  });
  refresh();
  setUpMore(pois.length);

  return {
    // Routing is there: the "Find nearest" chips, and what the link that brought us here asked for.
    ready() {
      refresh();
      // map.html?nearest=<layer id>, from the start page and the emergency guide:
      // show that layer and find the closest one. Without road data, just show
      // the layer; without a location the route starts from home, or says so.
      const wanted = rows.get(wantedId);
      if (wanted) openNearest(map, geolocate, wanted, showNearest, showAll);
    },
  };
}

// A coloured disc with the layer's icon, as in the design's lists and chips.
function disc(poi, size) {
  const el = Object.assign(document.createElement("span"), { className: "disc" });
  el.style.setProperty("--size", `${size}px`);
  el.style.background = poiCss(poi);
  if (POI_ICONS[poi.id]) el.append(icon(POI_ICONS[poi.id]));
  return el;
}

// On a phone the sheet at the bottom pushes the map's attribution and the
// route toast up with it.
function setUpSheet() {
  const area = $("map-area");
  const panel = $("panel");
  const phone = window.matchMedia("(max-width: 599px)");
  const place = () => {
    const height = phone.matches ? panel.offsetHeight : 0;
    area.style.setProperty("--below", `${height}px`);
    area.style.setProperty("--toast-bottom", `${height + 12}px`);
  };
  new ResizeObserver(place).observe(panel);
  phone.addEventListener("change", place);
}

function setUpMore(count) {
  const sheet = $("layers");
  const more = $("layers-more");
  if (count <= SHOWN_LAYERS) return;
  more.hidden = false;
  const show = (all) => {
    sheet.classList.toggle("all", all);
    more.setAttribute("aria-expanded", String(all));
    more.textContent = all ? t(lang, "showFewer") : t(lang, "showAllN").replace("{n}", count);
  };
  show(false);
  more.addEventListener("click", () => show(!sheet.classList.contains("all")));
}

// MapLibre's location button switches itself off for good once location is
// refused. Switch it back on when it is allowed again: the permission
// changes, or the person comes back from the settings.
function reviveLocate(map) {
  const revive = () => navigator.permissions?.query({ name: "geolocation" }).then((status) => {
    status.onchange = revive;
    const button = map.getContainer().querySelector(".maplibregl-ctrl-geolocate");
    if (status.state === "denied" || !button?.disabled) return;
    button.disabled = false;
    button.title = t(lang, "findMyLocation");
    button.setAttribute("aria-label", button.title);
  }).catch(() => {});
  revive();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) revive(); });
}

// Shows your position and asks for the nearest (which waits for a position itself).
async function openNearest(map, geolocate, row, showNearest, showAll) {
  if (!routing) {
    // No road data: the layer fits the screen, and there is no route to wait for.
    $("route-panel").hidden = true;
    $("route-panel").classList.remove("is-loading");
    $("place").removeAttribute("aria-busy");
    showAll(row);
    return;
  }
  if (!tracking) geolocate.trigger();
  showNearest(row);
}

function setPoiVisible(map, poi, visible) {
  const source = `poi-${poi.id}`;
  const circle = `${source}-circle`;
  const label = `${source}-label`;

  // Before the style is ready the places wait: style.load draws the ones that are on.
  if (!styleReady) return;
  if (!map.getSource(source)) {
    if (!visible) return;
    // Loaded on first use so an unused layer costs nothing.
    map.addSource(source, { type: "geojson", data: `page://${poi.file}` });
    const dark = isDark();
    map.addLayer({
      id: circle,
      type: "circle",
      source,
      paint: {
        "circle-color": poiColor(poi),
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, 2.5, 10, 5, 15, 8],
        // The ring keeps a dot readable on any ground.
        "circle-stroke-color": dark ? "#f5f5f7" : "#ffffff",
        "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 5, 0.5, 12, 1.5],
      },
    });
    map.addLayer({
      id: label,
      type: "symbol",
      source,
      minzoom: 12,
      layout: {
        "text-field": ["coalesce", ["get", `name:${lang}`], ["get", "name"], ""],
        "text-font": LABEL_FONT,
        "text-size": 12,
        "text-offset": [0, 1.1],
        "text-anchor": "top",
        "text-optional": true,
      },
      paint: {
        "text-color": cssValue("--text-primary"),
        "text-halo-color": dark ? "#000000b3" : "#ffffffe6",
        "text-halo-width": 1.5,
      },
    });
    // Listening once is enough: the layer id stays the same when the style is swapped.
    if (!wired.has(poi.id)) {
      wired.add(poi.id);
      map.on("click", circle, (event) => showPopup(map, poi, event.features[0]));
      map.on("mouseenter", circle, () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", circle, () => { map.getCanvas().style.cursor = ""; });
    }
    return;
  }

  const visibility = visible ? "visible" : "none";
  map.setLayoutProperty(circle, "visibility", visibility);
  map.setLayoutProperty(label, "visibility", visibility);
}
const wired = new Set();
let styleReady = false; // the basemap's style is loaded, so layers can be added

function showPopup(map, poi, feature) {
  const props = feature.properties ?? {};
  const root = Object.assign(document.createElement("div"), { className: "poi-popup" });
  const line = (tag, text, className) => {
    if (!text) return;
    root.append(Object.assign(document.createElement(tag), { textContent: text, className: className ?? "" }));
  };

  const kind = pick(lang, poi.label);
  line("p", kind, "kind");
  const name = props[`name:${lang}`] || props.name;
  line("h3", name || kind);

  const street = [props["addr:street"], props["addr:housenumber"]].filter(Boolean).join(" ");
  line("p", [street, props["addr:city"]].filter(Boolean).join(", "));
  if (props.opening_hours) line("p", `${t(lang, "openingHours")}: ${props.opening_hours}`);
  const phone = props.phone || props["contact:phone"];
  if (phone) line("p", `${t(lang, "phone")}: ${phone}`);
  if (props.operator) line("p", `${t(lang, "operator")}: ${props.operator}`);

  const popup = new maplibregl.Popup({ offset: 10 }).setLngLat(feature.geometry.coordinates);
  const buttons = routing?.buttons(feature.geometry.coordinates, () => popup.remove(), name);
  if (buttons) root.append(buttons);
  popup.setDOMContent(root).addTo(map);
}
