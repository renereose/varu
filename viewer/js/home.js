// The start page: the nearest shelter, what is nearby, the emergency guide's
// way in, how ready you are, and what is on this device. Everything on it
// is read from this device (the manifest, the layers' files, the guide, the
// ticks and the plan saved in this browser); nothing is invented.

import {
  applyStrings, currentLanguage, engineWaiting, loadManifest, loadStatus, pick, t,
} from "./common.js";
import { guideSource, PLAN_KEY, readJson, SUPPLIES_KEY } from "./guide-data.js";
import { icon } from "./icons.js";
import { byRoad, closestPlace } from "./nearest.js";
import { POI_ICONS, poiCss, typeLabel } from "./poi-meta.js";
import { formatDate, initShell } from "./shell.js";
import { setBusy, setDisabled } from "./ui.js";

const [manifest, status] = await Promise.all([loadManifest(), loadStatus()]);
const lang = currentLanguage(manifest);
applyStrings(lang);
initShell(manifest, lang, status);
document.title = pick(lang, manifest.name) || "Varu";
document.getElementById("home-title").textContent = document.title;

const $ = (id) => document.getElementById(id);
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
const nbsp = (text) => text.replaceAll(" ", " ");
const fill = (text, values) => Object.entries(values).reduce((out, [key, value]) => out.replace(`{${key}}`, value), text);

const pois = manifest.pois ?? [];
const guides = await guideSource(manifest).guides().catch(() => ({}));

function distance(metres) {
  const km = metres >= 1000;
  return nbsp(new Intl.NumberFormat(lang, {
    style: "unit", unit: km ? "kilometer" : "meter", maximumFractionDigits: km && metres < 10000 ? 1 : 0,
  }).format(km ? metres / 1000 : Math.round(metres)));
}
function duration(seconds) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const h = Math.floor(minutes / 60);
  return h ? `${h} h ${minutes % 60} min` : `${minutes} min`;
}

// One request for each layer's file, whoever asks first.
const layerFiles = new Map();
const layerData = (poi) => {
  if (!layerFiles.has(poi.id)) layerFiles.set(poi.id, fetch(poi.file).then((res) => res.json()).catch(() => null));
  return layerFiles.get(poi.id);
};

// ---------- Nearby ----------

const NEARBY = ["hospital", "pharmacy", "water"];
const nearbyPois = manifest.map ? NEARBY.map((id) => pois.find((poi) => poi.id === id)).filter((poi) => poi && poi.count !== 0) : [];
$("nearby").hidden = nearbyPois.length === 0;

// A tile for each layer: how far and how long on foot, or, with no position, "Open on the map".
function paintNearby(items) {
  $("near-list").replaceChildren(...nearbyPois.map((poi) => {
    const item = items?.find((i) => i.poi === poi);
    const kind = typeLabel(lang, poi);
    const mark = el("span", { className: "near-icon" }, icon(POI_ICONS[poi.id] ?? "map"));
    mark.style.background = poiCss(poi);
    const link = el("a", { className: "near", href: `map.html?nearest=${encodeURIComponent(poi.id)}` }, mark,
      el("span", { className: "near-name", textContent: kind }));
    if (item) {
      const time = duration(item.seconds);
      link.append(
        el("strong", { className: "near-dist num", textContent: distance(item.metres) }),
        el("span", { className: "near-time num", textContent: time }),
        el("span", { className: "near-time-long num", textContent: t(lang, "homeOnFoot").replace("{t}", nbsp(time)) }));
    } else {
      link.append(el("span", { className: "near-open", textContent: t(lang, "homeOpenOnMap") }));
    }
    link.append(icon("chevron-right", "near-chev"));
    return el("li", {}, link);
  }));
}
paintNearby(null);

let nearbyRun = 0;
async function updateNearby(here) {
  const mine = ++nearbyRun;
  const items = (await Promise.all(nearbyPois.map(async (poi) => {
    const best = closestPlace(here, await layerData(poi), lang);
    return best && { poi, ...best };
  }))).filter(Boolean);
  if (mine !== nearbyRun) return;
  paintNearby(items);
  if (!manifest.routing || engineWaiting()) return;
  await Promise.all(items.map((item) => byRoad(here, item)));
  if (mine === nearbyRun) paintNearby(items);
}

// ---------- Nearest shelter ----------

const shelterLayer = manifest.map ? pois.find((poi) => poi.id === "shelter") : null;
const card = $("nearest");
card.hidden = !shelterLayer;

// "Nearest shelter": the closest by road when the drive has road data, else as the crow flies.
const NEAREST_TRIES = 5;
const LOCATE_MS = 8000;

if (shelterLayer) {
  const primary = $("place-primary");
  const label = $("place-primary-label");
  const frame = $("hero-map");
  const bounds = manifest.map.bounds;
  const inside = ([lon, lat]) => !bounds || (lon >= bounds[0] && lon <= bounds[2] && lat >= bounds[1] && lat <= bounds[3]);
  // The picture is the real map, loaded only once there is a trip to show on it.
  let heroMap = null;
  const withMap = (use) => {
    heroMap ??= import("./homemap.js")
      .then((module) => module.startHomeMap({ frame, canvas: $("hero-map-canvas"), manifest, lang }))
      .catch(() => null);
    heroMap.then((map) => map && use(map));
  };

  let shelters = null; // a promise of [{ lngLat, name }], requested once
  let features = [];
  let run = 0; // the latest attempt; an older one stops when it wakes
  let ready = false;
  let shown = false; // a card with a shelter on it, which "Finding you" leaves in place

  const show = (state, title, body) => {
    ready = state === "ready";
    if (state === "finding" && shown) {
      $("place-meta").textContent = t(lang, "homeFinding");
    } else {
      $("place-title").textContent = title;
      $("place-meta").textContent = body;
    }
    card.dataset.state = state;
    const away = state === "denied" || state === "nofix";
    label.textContent = t(lang, state === "denied" ? "homeAllowLocation" : state === "nofix" ? "shareRetry" : "directions");
    $("place-search").hidden = !away;
    if (away) frame.hidden = true;
    setBusy(primary, false);
    setDisabled(primary, state === "finding");
  };

  function loadShelters() {
    shelters ??= layerData(shelterLayer).then((data) => {
      features = data?.features ?? [];
      return features.map((f) => ({
        lngLat: f.geometry.coordinates,
        name: f.properties?.[`name:${lang}`] || f.properties?.name || "",
      }));
    });
    return shelters;
  }

  function locate() {
    return new Promise((resolve) => {
      if (!navigator.geolocation) return resolve({ error: "denied" });
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lngLat: [pos.coords.longitude, pos.coords.latitude] }),
        (err) => resolve({ error: err.code === 1 ? "denied" : "nofix" }),
        { enableHighAccuracy: true, timeout: LOCATE_MS, maximumAge: 5 * 60 * 1000 });
    });
  }

  // The closest few as the crow flies, at once.
  function closest(origin, places) {
    const [x, y] = origin;
    const k = Math.cos((y * Math.PI) / 180);
    // Flat-earth distance, fine for ranking within a country.
    const crow = ({ lngLat: [lon, lat] }) => Math.hypot((lon - x) * k, lat - y) * 111320;
    return [...places].sort((a, b) => crow(a) - crow(b)).slice(0, NEAREST_TRIES).map((place) => ({ place, metres: crow(place), seconds: null }));
  }

  // Of those, the nearest on foot, once the routes come (Varu online first downloads the roads).
  async function walking(origin, near) {
    const point = ([lon, lat]) => `${lat.toFixed(6)},${lon.toFixed(6)}`;
    const routes = await Promise.all(near.map(({ place }) =>
      fetch(`api/route?from=${point(origin)}&to=${point(place.lngLat)}&mode=foot`)
        .then((res) => (res.ok ? res.json() : null))
        .then((body) => (body?.properties ? body : null), () => null)));
    const lengths = routes.map((r) => r?.properties.distance_m ?? Infinity);
    const best = lengths.indexOf(Math.min(...lengths));
    if (!routes[best]) return null;
    const { distance_m: metres, duration_s: seconds } = routes[best].properties;
    return { place: near[best].place, metres, seconds, line: routes[best].geometry };
  }

  function showBest(best, from) {
    shown = true;
    show("ready", best.place.name || t(lang, "homePublicShelter"), [
      t(lang, "homePublicShelter"),
      distance(best.metres),
      best.seconds && t(lang, "homeOnFoot").replace("{t}", nbsp(duration(best.seconds))),
    ].filter(Boolean).join(" · "));
    if (!inside(from)) { frame.hidden = true; return; }
    frame.hidden = false;
    withMap((map) => {
      map.shelters(features);
      map.trip({ from, to: best.place.lngLat, line: best.line });
    });
  }

  // `asked`: the person pressed the button, so a refusal is explained rather than offered again.
  async function find(byKeyboard = false, asked = false) {
    const mine = ++run;
    show("finding", t(lang, "homeFinding"), t(lang, "homeFindingBody"));
    const [places, fix] = await Promise.all([loadShelters(), locate()]);
    if (mine !== run) return;
    if (places.length === 0) { card.hidden = true; return; } // no list to look in
    if (fix.error) {
      const denied = fix.error !== "nofix";
      show(denied ? "denied" : "nofix", t(lang, denied && !asked ? "homeNoLocTitle" : denied ? "homeNoAccess" : "homeNoFix"),
        t(lang, denied ? (asked ? (window.VaruAndroid ? "homeNoAccessApp" : "homeNoAccessBody") : "homeNoLocBody") : "homeNoFixBody"));
      if (byKeyboard) primary.focus();
      return;
    }
    updateNearby(fix.lngLat);
    // Show the nearest straight away, then the nearest on foot when the routes are in.
    const near = closest(fix.lngLat, places);
    showBest(near[0], fix.lngLat);
    if (!manifest.routing) return;
    const best = await walking(fix.lngLat, near);
    if (mine === run && best) showBest(best, fix.lngLat);
  }

  // "Start navigation": the map opens on the nearest shelter, as it does from the guide.
  primary.addEventListener("click", (event) => {
    if (ready) location.href = "map.html?nearest=shelter";
    else find(event.detail === 0, true);
  });

  // Location is only asked for when it is already allowed, or when the button is pressed.
  show("finding", t(lang, "homeFinding"), t(lang, "homeFindingBody"));
  loadShelters();
  const blocked = () => {
    run++;
    show("denied", t(lang, "homeNoLocTitle"), t(lang, "homeNoLocBody"));
  };
  (navigator.permissions?.query({ name: "geolocation" }) ?? Promise.reject()).catch(() => null).then((permission) => {
    if (!permission) return find();
    const settle = () => (permission.state === "granted" ? find() : blocked());
    permission.addEventListener("change", settle);
    settle();
  });
} else if (nearbyPois.length) {
  // No shelter list, but the nearby tiles still want a position, when it is already allowed.
  navigator.permissions?.query({ name: "geolocation" }).then((permission) => {
    if (permission.state === "granted") {
      navigator.geolocation.getCurrentPosition((pos) => updateNearby([pos.coords.longitude, pos.coords.latitude]), () => {},
        { maximumAge: 5 * 60 * 1000, timeout: 8000 });
    }
  }).catch(() => {});
}

// ---------- In an emergency ----------

// The guide's situations by id; the three shown here, then the way to all of them.
const situations = guides.situations ?? [];
const SITUATIONS = [["power", "zap", "homeSitPower"], ["warning", "siren", "homeSitSiren"], ["storm", "cloud-lightning", "homeSitStorm"]];
const tiles = SITUATIONS.filter(([id]) => situations.some((s) => s.id === id)).map(([id, glyph, key]) =>
  el("a", { className: "sit", href: `ready.html#situation-${id}` }, icon(glyph), el("strong", { textContent: t(lang, key) })));
if (situations.length) {
  tiles.push(el("a", { className: "sit sit-all", href: "ready.html#situations" }, icon("arrow-right"),
    el("strong", { textContent: t(lang, "homeAllSituations").replace("{n}", situations.length) })));
}
$("sit-grid").replaceChildren(...tiles);
$("sit-grid").hidden = tiles.length === 0;

// ---------- Your readiness ----------

const supplyIds = (guides.supplies?.groups ?? []).flatMap((group) => group.items.map((item) => item.id));
$("ready-supplies").hidden = supplyIds.length === 0;
if (supplyIds.length) {
  const saved = readJson(SUPPLIES_KEY, []);
  const have = Array.isArray(saved) ? supplyIds.filter((id) => saved.includes(id)).length : 0;
  const meter = $("supplies-meter");
  meter.setAttribute("aria-label", t(lang, "homeSupplies"));
  meter.setAttribute("aria-valuemax", supplyIds.length);
  meter.setAttribute("aria-valuenow", have);
  meter.setAttribute("aria-valuetext", fill(t(lang, "homeSuppliesCount"), { n: have, total: supplyIds.length }));
  $("supplies-bar").style.width = `${(have / supplyIds.length) * 100}%`;
  $("supplies-count").textContent = fill(t(lang, "homeSuppliesCount"), { n: have, total: supplyIds.length });
  // Nothing ticked yet: say what the list is for.
  if (have === 0 && guides.supplies.days) {
    $("supplies-hint").textContent = fill(t(lang, "homeSuppliesHint"), { n: supplyIds.length, days: guides.supplies.days });
  }
}

// A plan is ready once it names someone to call or a place to meet.
const plan = readJson(PLAN_KEY, {});
const filled = (value) => typeof value === "string" && value.trim() !== "";
const planReady = (Array.isArray(plan.contacts) && plan.contacts.some((c) => c && (filled(c.name) || filled(c.phone))))
  || filled(plan.near) || filled(plan.far) || filled(plan.nearPlace) || filled(plan.farPlace);
$("plan-state").classList.toggle("is-ready", planReady);
$("plan-state").replaceChildren(...(planReady ? [icon("circle-check"), t(lang, "homePlanReady")] : [t(lang, "homePlanMake")]));
$("plan-hint").textContent = planReady ? "" : t(lang, "homePlanHint");

// ---------- This device ----------

const web = document.querySelector("script[data-scope]")?.dataset; // sw.js adds it in the web app
const online = web && "live" in web;
const installed = web && !online; // the web app, with its files saved here
// There is no "update available" signal on this device, so "Update" is a way to the installer, not a claim.
const update = window.VaruAndroid?.downloads ? () => window.VaruAndroid.downloads()
  : window.VaruDesktop?.manage ? () => window.VaruDesktop.manage()
    : installed ? `${web.scope}?manage` : null;

const nameOf = (name) => pick(lang, name).replace(/^Varu\s*[–-]\s*/, "");
const countries = (manifest.regions?.length > 1 ? manifest.regions.map((r) => r.name) : [manifest.name]).map(nameOf).filter(Boolean);
const build = /^(\d{4})(\d{2})(\d{2})$/.exec(manifest.map?.build ?? "");
const mapDate = build ? formatDate(lang, `${build[1]}-${build[2]}-${build[3]}T12:00`, "short") : "";

const action = (text, target) => (typeof target === "function"
  ? el("button", { type: "button", className: "dev-action", textContent: text, onclick: target })
  : el("a", { className: "dev-action", href: target, textContent: text }));
const row = (text, ...rest) => el("li", { className: "dev-row" }, el("span", { className: "dev-text", textContent: text }), ...rest);

const rows = [];
if (online) {
  // Nothing of Varu is stored here: say so, and offer the copy.
  rows.push(row(t(lang, "localStatusLive")),
    row(t(lang, "settingsInstall"), action(t(lang, "installApp"), `${web.scope}?region=${encodeURIComponent(web.live)}`)));
} else {
  if (mapDate) rows.push(row(t(lang, "homeOfflineMap").replace("{date}", mapDate), ...(update ? [action(t(lang, "homeUpdate"), update)] : [])));
  if (countries.length) rows.push(row(t(lang, "settingsCountries"), el("span", { className: "dev-value", textContent: countries.join(", ") })));
}
$("device-list").replaceChildren(...rows);
$("device").hidden = rows.length === 0;

const docs = manifest.documents ?? [];
$("documents").hidden = docs.length === 0;
$("doc-list").replaceChildren(...docs.map((doc) => {
  const link = el("a", { className: "il-row", href: doc.file },
    el("span", { className: "il-icon" }, icon("clipboard-list")),
    el("span", { className: "il-body" },
      el("span", { className: "il-text" }, el("strong", { textContent: pick(lang, doc.title) || doc.file })),
      icon("chevron-right", "il-chevron")));
  if (doc.file.endsWith(".pdf")) link.target = "_blank";
  return el("li", {}, link);
}));
