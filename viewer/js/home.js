import {
  applyStrings, currentLanguage, formatBytes, loadManifest, loadStatus, pick, plural, t,
} from "./common.js";
import { icon } from "./icons.js";
import { initShare } from "./share.js";
import { initShell } from "./shell.js";
import { setBusy, setDisabled } from "./ui.js";

const [manifest, status, books, guides] = await Promise.all([
  loadManifest(),
  loadStatus(),
  fetch("api/library").then((res) => (res.ok ? res.json() : [])).catch(() => []),
  fetch("guides.json").then((res) => (res.ok ? res.json() : {})).catch(() => ({})),
]);
const lang = currentLanguage(manifest);
applyStrings(lang);
initShell(manifest, lang, status);
document.title = pick(lang, manifest.name) || "Varu";

const $ = (id) => document.getElementById(id);
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
const nbsp = (text) => text.replaceAll(" ", " ");

for (const img of document.querySelectorAll("img[data-alt]")) img.alt = t(lang, img.dataset.alt);

// A phone using a computer's drive over Wi-Fi stores nothing itself.
$("hero-lead").textContent = t(lang, status.remote ? "homeLeadRemote" : "homeLead");

const pois = manifest.pois ?? [];
const shelterLayer = manifest.map ? pois.find((poi) => poi.id === "shelter") : null;
const hasLibrary = Boolean(status.library) && books.length > 0;

// ---------- Hero ----------

$("find-shelter").hidden = !shelterLayer;
$("search-library").hidden = !hasLibrary;
// The picture is the real map, started once the page has drawn; until then, and if it cannot start, the land colour.
$("hero-map").hidden = !manifest.map;

// "Nearest shelter": the closest by road when the drive has road data, else as the crow flies.
const NEAREST_TRIES = 5;
const LOCATE_MS = 8000;
const LOCATE_MAX_AGE = 5 * 60 * 1000;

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

const card = $("place");
// Imported on the side so the page's own script is not held up by it; calls wait for the map's code.
const heroMap = import("./homemap.js")
  .then((module) => module.startHomeMap({ frame: $("hero-map"), canvas: $("hero-map-canvas"), card, manifest, lang }))
  .catch(() => null);
// Tapping the picture opens the map, as "All shelters" does.
$("hero-map").addEventListener("click", (event) => {
  if (!card.contains(event.target) && !event.target.closest("a")) location.href = "map.html";
});

if (shelterLayer) {
  const primary = $("place-primary");
  const label = $("place-primary-label");
  const count = shelterLayer.count ?? 0;
  card.hidden = false;
  $("place-all-wide").textContent = t(lang, "homeAllShelters").replace("{n}", count.toLocaleString(lang));
  $("place-all-narrow").textContent = t(lang, "homeAllSheltersShort").replace("{n}", count.toLocaleString(lang));

  let shelters = null; // a promise of [{ lngLat, name }], requested once
  let run = 0; // the latest attempt; an older one stops when it wakes
  let ready = false;

  const show = (state, title, body) => {
    ready = state === "ready";
    $("place-title").textContent = title;
    $("place-meta").textContent = body;
    card.dataset.state = state;
    label.textContent = t(lang, state === "denied" || state === "nofix" ? "shareRetry" : "homeDirections");
    setBusy(primary, false);
    setDisabled(primary, state === "finding");
  };

  // One request, whoever asks first; the picture gets the shelters whatever the state of the card.
  function loadShelters() {
    shelters ??= fetch(shelterLayer.file).then((res) => res.json()).then((data) => data.features ?? []).catch(() => []).then((features) => {
      heroMap.then((map) => map?.shelters(features));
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
        { enableHighAccuracy: true, timeout: LOCATE_MS, maximumAge: LOCATE_MAX_AGE });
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
    show("ready", best.place.name || t(lang, "homePublicShelter"), [
      t(lang, "homePublicShelter"),
      distance(best.metres),
      best.seconds && t(lang, "homeOnFoot").replace("{t}", nbsp(duration(best.seconds))),
    ].filter(Boolean).join(" · "));
    heroMap.then((map) => map?.trip({ from, to: best.place.lngLat, line: best.line }));
  }

  async function find(byKeyboard = false) {
    const mine = ++run;
    show("finding", t(lang, "homeFinding"), t(lang, "homeFindingBody"));
    const [places, fix] = await Promise.all([loadShelters(), locate()]);
    if (mine !== run) return;
    if (places.length === 0) { card.hidden = true; return; } // no list to look in
    if (fix.error) {
      const denied = fix.error !== "nofix";
      show(denied ? "denied" : "nofix", t(lang, denied ? "homeNoAccess" : "homeNoFix"),
        t(lang, denied ? (window.VaruAndroid ? "homeNoAccessApp" : "homeNoAccessBody") : "homeNoFixBody"));
      if (byKeyboard) primary.focus();
      return;
    }
    // Show the nearest straight away, then the nearest on foot when the routes are in.
    const near = closest(fix.lngLat, places);
    showBest(near[0], fix.lngLat);
    if (!manifest.routing) return;
    const best = await walking(fix.lngLat, near);
    if (mine === run && best) showBest(best, fix.lngLat);
  }

  primary.addEventListener("click", (event) => {
    if (ready) location.href = "map.html?nearest=shelter";
    else find(event.detail === 0);
  });

  // Location is only asked for when it is already allowed, or when "Try again" is pressed.
  show("finding", t(lang, "homeFinding"), t(lang, "homeFindingBody"));
  loadShelters();
  const blocked = () => {
    run++;
    show("denied", t(lang, "homeNoAccess"), t(lang, window.VaruAndroid ? "homeNoAccessApp" : "homeNoAccessBody"));
  };
  (navigator.permissions?.query({ name: "geolocation" }) ?? Promise.reject()).catch(() => null).then((permission) => {
    if (!permission) return find();
    const settle = () => (permission.state === "granted" ? find() : blocked());
    permission.addEventListener("change", settle);
    settle();
  });
}

// ---------- In an emergency ----------

const situations = (guides.situations ?? []).filter((s) => s.id !== "call-112");
const textOf = (s) => s[lang] ?? s.en ?? Object.values(s).find((v) => v?.title) ?? {};
$("situations").hidden = situations.length === 0;
if (situations.length) {
  const titles = situations.map((s) => textOf(s).title).filter(Boolean);
  $("sit-eyebrow").textContent = `${t(lang, "homeStepByStep")} · ${plural(lang, "situations", situations.length)}`;
  $("sit-words").replaceChildren(...titles.slice(0, 11).map((title, i) =>
    el("span", { className: i % 2 ? "alt" : "", textContent: /[.!?]$/.test(title) ? `${title} ` : `${title}. ` })));
  $("sit-rows").replaceChildren(...situations.slice(0, 5).map((s) => el("li", {},
    el("a", { className: "il-row", href: `ready.html#situation-${s.id}` },
      el("span", { className: "il-body" },
        el("span", { className: "il-text" }, el("strong", { textContent: textOf(s).title })),
        icon("chevron-right", "il-chevron"))))));
  $("sit-all").replaceChildren(t(lang, "homeAllSituations").replace("{n}", situations.length), icon("chevron-right"));
}

// ---------- On this device ----------

// Book sizes come from the manifest, which names a book by its file.
const sizeOf = Object.fromEntries((manifest.library ?? []).map((zim) =>
  [(zim.file ?? "").split("/").pop().replace(/\.zim$/, ""), zim.size]));
const total = books.reduce((sum, b) => sum + (sizeOf[b.id] ?? 0), 0);

$("home-library").hidden = !hasLibrary;
const search = $("home-search");
const searchText = total ? t(lang, "homeSearchSize").replace("{size}", nbsp(formatBytes(total))) : t(lang, "searchLibrary");
search.q.placeholder = searchText;
search.q.setAttribute("aria-label", t(lang, "searchLibrary"));
$("home-books").replaceChildren(...books.map((b) => el("li", {},
  el("a", { className: "il-row", href: `library/${encodeURIComponent(b.id)}/` },
    el("span", { className: `il-icon ${/med/i.test(b.id) ? "book-med" : "book-wiki"}` },
      icon(/med/i.test(b.id) ? "heart-pulse" : "book-open")),
    el("span", { className: "il-body" },
      el("span", { className: "il-text" }, el("strong", { textContent: b.title })),
      el("span", { className: "il-value num", textContent: nbsp(formatBytes(sizeOf[b.id])) }))))));
// With no library the map takes the row.
$("here-row").classList.toggle("single", !hasLibrary);

// Each layer's icon and, where the design names one, its colour.
const LAYER_ICONS = {
  shelter: "shield", "shelter-osm": "shield", "shelter-helsinki": "shield", hospital: "hospital", pharmacy: "pill", water: "droplet",
  spring: "droplets", clinic: "stethoscope", fuel: "fuel", food: "shopping-basket", police: "badge", rescue: "flame", border: "flag",
};
const LAYER_DISCS = {
  shelter: "shelter", hospital: "hospital", pharmacy: "pharmacy", water: "water", fuel: "fuel", food: "grocery", police: "police", rescue: "rescue",
};
$("home-map").hidden = !manifest.map;
if (manifest.map) {
  const count = shelterLayer?.count;
  $("map-title").textContent = count ? t(lang, "homeMapTitle").replace("{n}", count.toLocaleString(lang)) : t(lang, "homeMapTitlePlain");
  $("map-lead").textContent = [
    pois.length ? t(lang, "homeMapLead").replace("{layers}", plural(lang, "layerCount", pois.length)) : t(lang, "homeMapLeadPlain"),
    manifest.routing && t(lang, "homeMapRoute"),
  ].filter(Boolean).join(" ");
  // The layers with a colour in the design come first.
  const ordered = [...pois.filter((p) => p.id in LAYER_DISCS), ...pois.filter((p) => !(p.id in LAYER_DISCS))];
  const rows = ordered.map((poi) => {
    const disc = el("span", { className: "layer-disc" }, icon(LAYER_ICONS[poi.id] ?? "map"));
    disc.style.background = poi.id in LAYER_DISCS ? `var(--disc-${LAYER_DISCS[poi.id]})` : poi.color;
    return el("li", { className: "layer" }, disc,
      el("span", { className: "layer-name", textContent: pick(lang, poi.label) }),
      el("span", { className: "layer-count num", textContent: poi.count ? poi.count.toLocaleString(lang) : "" }));
  });
  if (ordered.length > 4) {
    rows.push(el("li", { className: "layers-more", textContent: t(lang, "homeMoreLayers").replace("{layers}", plural(lang, "layerCount", ordered.length - 4)) }, icon("chevron-right")));
  }
  $("map-layers").replaceChildren(...rows);
}

const docs = manifest.documents ?? [];
$("documents").hidden = docs.length === 0;
$("doc-list").replaceChildren(...docs.map((doc) => {
  const link = el("a", { className: "il-row", href: doc.file },
    el("span", { className: "il-icon" }, icon("clipboard-list")),
    el("span", { className: "il-body" },
      el("span", { className: "il-text" }, el("strong", { textContent: pick(lang, doc.title) || doc.file })),
      el("span", { className: "il-value num", textContent: nbsp(formatBytes(doc.size)) })));
  if (doc.file.endsWith(".pdf")) link.target = "_blank";
  return el("li", {}, link);
}));

// In the Android app, the installer to update or add to what is on the phone.
$("downloads").hidden = !window.VaruAndroid?.downloads;
$("downloads").addEventListener("click", () => window.VaruAndroid.downloads());

// ---------- Sharing ----------

$("lan-note").hidden = !(status.lan && status.remote);
initShare($("share-host"), status, () => lang, "home");
