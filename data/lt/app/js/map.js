import * as maplibregl from "../vendor/maplibre-gl.mjs";
import {
  applyStrings, currentLanguage, isDark, loadManifest, pick, store, stored, t,
} from "./common.js";
import { initShell } from "./shell.js";
import { SOURCE, setUpBasemap } from "./basemap.js";
import { LayersButton, setUpLayers } from "./layers-ui.js";
import { setUpMarkers } from "./markers.js";
import { setUpNearby } from "./nearby.js";
import { POI_ICONS, placeOf, poiCss, typeLabel } from "./poi-meta.js";
import { pinElement, setUpRouting } from "./route.js";
import { setUpSaved } from "./saved.js";
import { setUpSearch } from "./search.js";
import { phoneTop, setUpSheet, sheetCover } from "./sheet.js";
import { inlineError } from "./ui.js";

const POI_STATE_KEY = "varu.pois";
const SHELTERS = ["shelter", "shelter-helsinki"];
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
  const buildStyle = setUpBasemap(maplibregl, { manifest, mapInfo, lang, base });
  // MapLibre loads GeoJSON in its own worker, whose requests WebKit sends
  // past the web app's service worker. "page://" has the page fetch it.
  maplibregl.addProtocol("page", async ({ url }, abort) => {
    const res = await fetch(url.replace("page://", base), { signal: abort.signal });
    if (!res.ok) throw new Error(`${res.status} for ${url}`);
    return { data: await res.json() };
  });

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
  const markers = setUpMarkers(map, { lang, onPick: (poi, feature) => picked(poi, feature) });
  map.on("style.load", () => markers.styleLoaded());
  document.addEventListener("varu-theme", () => {
    markers.pause();
    map.setStyle(buildStyle(isDark()), { diff: false });
  });

  // Top right, in order: the layers, your location, then the zoom buttons a wide screen has.
  const layersButton = new LayersButton(lang);
  map.addControl(layersButton, "top-right");
  // Your position. A phone's GPS works offline; a laptop usually locates itself
  // online. Browsers allow it only on localhost, not on a drive shared with -lan.
  const geolocate = new maplibregl.GeolocateControl({
    positionOptions: { enableHighAccuracy: true },
    trackUserLocation: true,
  });
  map.addControl(geolocate, "top-right");
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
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
  const saved = setUpSaved(map, { lang, geolocate, routing: () => routing });
  const status = setUpStatus(map);
  // The search box and the layers list are there at once (they come from the
  // manifest); routing waits for the style.
  let picked = () => {};
  const places = setUpPois(map, geolocate, markers, layersButton, (fn) => { picked = fn; });
  setUpSearch(map, { manifest, lang, base, routing: () => routing, geolocate });
  map.on("load", () => {
    routing = setUpRouting(map, { manifest, lang, geolocate, markers, saved });
    places.ready();
    saved.ready();
    status.tilesDone();
  });
  setUpSheet({ map, area: $("map-area"), panel: $("panel"), lang });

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

function setUpPois(map, geolocate, markers, layersButton, onPicked) {
  const pois = manifest.pois ?? [];
  if (pois.length === 0) {
    layersButton.container.hidden = true;
    return { ready() {} };
  }
  const byId = new Map(pois.map((poi) => [poi.id, poi]));

  let saved = null;
  try { saved = JSON.parse(stored(POI_STATE_KEY) ?? "null"); } catch { /* ignore */ }
  // Saved ids can name layers of another drive on the same address.
  const enabled = new Set((Array.isArray(saved) ? saved : pois.filter((p) => p.default).map((p) => p.id))
    .filter((id) => byId.has(id)));
  let remembered = null; // what "Hide all" switched off, for "Show layers"

  // A region without a national shelter list (Finland) says so instead of offering "nearest".
  const noShelterList = !byId.has("shelter") && (byId.has("shelter-helsinki") || byId.has("shelter-osm"));

  const loaded = new Map();
  const dataOf = (poi) => {
    if (!loaded.has(poi.id)) {
      loaded.set(poi.id, fetch(`${base}${poi.file}`).then((res) => res.json()).catch(() => {
        loaded.delete(poi.id); // asked for again next time
        return null;
      }));
    }
    return loaded.get(poi.id);
  };
  const features = (data) => (data?.features ?? []).filter((f) => f.geometry?.type === "Point");
  const labelOf = (poi) => pick(lang, poi.label) || poi.id;
  // What a place card says about the layer it belongs to.
  const kindOf = (poi) => ({ id: poi.id, label: labelOf(poi), type: typeLabel(lang, poi), color: poiCss(poi), icon: POI_ICONS[poi.id] });

  // The whole layer, zoomed to fit: the card's "All 303 shelters".
  async function showAll(poi) {
    setEnabled(poi, true);
    const bounds = new maplibregl.LngLatBounds();
    for (const f of features(await dataOf(poi))) bounds.extend(f.geometry.coordinates);
    if (bounds.isEmpty()) return;
    const wide = window.matchMedia("(min-width: 600px)").matches;
    const panel = $("panel");
    const low = sheetCover(panel) + 40;
    map.fitBounds(bounds, {
      padding: wide ? { top: 60, bottom: 60, right: 100, left: panel.offsetWidth + 76 } : { top: phoneTop(map, 0, 80, low), left: 40, right: 40, bottom: low },
      maxZoom: 15, duration: 400,
    });
  }

  const showNearest = async (poi) => {
    setEnabled(poi, true);
    const data = await dataOf(poi);
    routing.nearest(features(data).map((f) => placeOf(f, lang)).map((place) => ({ ...place, name: place.name || labelOf(poi) })), {
      ...kindOf(poi), count: data?.features?.length ?? poi.count ?? 0, all: () => showAll(poi),
    });
  };

  // A place of a layer, from the map or the nearest list: its card with the way there.
  function pickPlace(poi, place) {
    if (routing) {
      routing.select({ ...place, name: place.name || typeLabel(lang, poi) }, kindOf(poi));
    } else {
      // No road data: there is no card, only where it is.
      map.flyTo({ center: place.lngLat, zoom: Math.max(map.getZoom(), 15) });
      showPopup(map, poi, { properties: place.props, geometry: { coordinates: place.lngLat } });
    }
  }
  onPicked((poi, feature) => pickPlace(poi, placeOf(feature, lang)));

  // The one place a layer is turned on or off: the sheet, the map and what is remembered.
  function setEnabled(poi, on) {
    if (on === enabled.has(poi.id)) return;
    if (on) enabled.add(poi.id); else enabled.delete(poi.id);
    markers.setVisible(poi, on);
    store(POI_STATE_KEY, JSON.stringify([...enabled]));
    layers.sync();
    nearby.refresh();
  }

  const layers = setUpLayers({
    area: $("map-area"), control: layersButton, lang, pois, finland: noShelterList,
    isOn: (id) => enabled.has(id),
    setOn: (id, on) => setEnabled(byId.get(id), on),
    hideAll() {
      remembered = [...enabled];
      for (const poi of pois) setEnabled(poi, false);
    },
    showAll() {
      for (const poi of pois) if (poi.count !== 0) setEnabled(poi, true);
    },
    // What was on before "Hide all", else what the region shows to begin with.
    restore() {
      const back = remembered?.length ? remembered : pois.filter((poi) => poi.default).map((poi) => poi.id);
      remembered = null;
      for (const id of back.length ? back : pois.filter((poi) => poi.count !== 0).map((poi) => poi.id)) setEnabled(byId.get(id), true);
    },
  });
  const nearby = setUpNearby({
    lang, pois, finland: noShelterList, geolocate, load: dataOf, routing: () => routing, isOn: (id) => enabled.has(id),
    choose: (place, poi) => pickPlace(poi, place),
    ask: (poi) => openNearest(map, geolocate, poi, showNearest, showAll),
  });

  // The places that are on draw themselves when the style is ready.
  for (const poi of pois) if (enabled.has(poi.id)) markers.setVisible(poi, true);
  layers.sync();

  return {
    // Routing is there: the nearest list can say how far by road, and what the link that brought us here asked for.
    ready() {
      nearby.refresh(true);
      // map.html?nearest=<layer id>, from the start page and the emergency guide:
      // show that layer and find the closest one. Without road data, just show
      // the layer; without a location the route starts from home, or says so.
      const wanted = byId.get(wantedId);
      if (wanted) openNearest(map, geolocate, wanted, showNearest, showAll);
    },
  };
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
async function openNearest(map, geolocate, poi, showNearest, showAll) {
  if (!routing) {
    // No road data: the layer fits the screen, and there is no route to wait for.
    $("route-panel").hidden = true;
    $("route-panel").classList.remove("is-loading");
    $("place").removeAttribute("aria-busy");
    showAll(poi);
    return;
  }
  if (!tracking) geolocate.trigger();
  showNearest(poi);
}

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
