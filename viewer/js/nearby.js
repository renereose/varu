// "Nearest to you": the closest shelter, hospital, water and pharmacy (and any
// other layer that is on) with how far and how long on foot. It reads the
// layers' own files, so it works with every layer hidden. Without a position
// the rows still offer the nearest; tapping one asks for the location.

import { engineWaiting, pick, t } from "./common.js";
import { icon } from "./icons.js";
import { byRoad, closestPlace, metres } from "./nearest.js";
import { disc, NEAREST_ALWAYS, typeLabel } from "./poi-meta.js";
import { formatDistance, formatDuration } from "./route.js";

const MOVED_M = 50; // a new position counts after this much movement
const GPS_MAX_AGE = 5 * 60 * 1000;

const $ = (id) => document.getElementById(id);
const el = (tag, className, ...children) => {
  const node = Object.assign(document.createElement(tag), { className });
  node.append(...children);
  return node;
};

/**
 * `load(poi)` gives a layer's GeoJSON; `routing()` the route module, once there is one;
 * `choose(place, poi)` opens a place's card; `ask(poi)` finds the nearest when there is
 * no position yet. Returns { refresh(force) }, for when the layers that are on change.
 */
export function setUpNearby({ lang, pois, finland, geolocate, load, routing, isOn, choose, ask }) {
  const list = $("nearest-list");
  const box = $("nearest-box");
  let here = null; // [lon, lat]
  let run = 0;
  let last = null; // the rows the list was last made for
  let timer = 0;

  const rowsWanted = () => {
    const shelter = (poi) => finland && poi.id.startsWith("shelter");
    const always = NEAREST_ALWAYS.map((id) => pois.find((poi) => poi.id === id));
    const others = pois.filter((poi) => !NEAREST_ALWAYS.includes(poi.id) && isOn(poi.id));
    return [...always, ...others].filter((poi) => poi && !shelter(poi) && poi.count !== 0);
  };

  // A row with a place, or (without a position) just the layer.
  function rowFor(item) {
    const { poi, place } = item;
    const kind = typeLabel(lang, poi);
    const text = el("span", "nr-text", el("span", "nr-name", place ? place.name || kind : pick(lang, poi.label) || poi.id));
    const away = place && formatDistance(item.metres, lang);
    // A place without a name of its own is called by its kind, which the line below need not repeat.
    text.append(el("small", "nr-sub", place ? (place.name ? `${kind} · ${away}` : away) : t(lang, "nearest")));
    const row = el("button", "nr-row", disc(poi, 30), text);
    row.type = "button";
    if (place) row.append(el("span", "nr-time num", formatDuration(item.seconds)));
    row.append(icon("chevron-right"));
    row.setAttribute("aria-label", place
      ? `${place.name || kind}, ${kind}, ${formatDistance(item.metres, lang)}, ${formatDuration(item.seconds)}`
      : `${t(lang, "nearest")}: ${pick(lang, poi.label) || poi.id}`);
    row.addEventListener("click", () => (place ? choose(place, poi) : ask(poi)));
    const li = document.createElement("li");
    li.append(row);
    return li;
  }

  // Finland has no national shelter list: the first row says so and leads to what to do.
  function finlandRow() {
    const grey = el("span", "disc", icon("shield"));
    grey.style.setProperty("--size", "30px");
    grey.style.background = "var(--glyph-clear)";
    const link = el("a", "nr-row nr-note", grey, el("span", "nr-text", el("span", "nr-name", t(lang, "finTitle"))), icon("chevron-right"));
    link.href = "ready.html#situation-shelter";
    const li = document.createElement("li");
    li.append(link);
    return li;
  }

  function paint(items) {
    list.replaceChildren(...(finland ? [finlandRow()] : []), ...items.map(rowFor));
    box.hidden = !list.children.length;
  }

  // The closest place of a layer, as the crow flies.
  async function closest(poi) {
    const best = closestPlace(here, await load(poi), lang);
    return best && { poi, ...best };
  }

  // The road's own distance and time, when it can say within a moment.
  const roadTime = async (item) => {
    if (routing() && !engineWaiting()) await byRoad(here, item);
  };

  // `force`: the position changed; otherwise only a different set of rows is worth a new look.
  async function refresh(force = false) {
    const wanted = rowsWanted();
    const key = wanted.map((poi) => poi.id).join();
    if (!force && key === last) return;
    last = key;
    const mine = ++run;
    if (!here) {
      paint(wanted.map((poi) => ({ poi })));
      return;
    }
    const items = (await Promise.all(wanted.map(closest))).filter(Boolean);
    if (mine !== run) return;
    paint(items);
    await Promise.all(items.map(roadTime));
    if (mine === run) paint(items);
  }

  function fix(lngLat) {
    if (here && metres(here, lngLat) < MOVED_M) return;
    here = lngLat;
    clearTimeout(timer);
    timer = setTimeout(() => refresh(true), 300);
  }

  geolocate.on("geolocate", (pos) => fix([pos.coords.longitude, pos.coords.latitude]));
  // A position that is already allowed needs no question; otherwise the rows wait to be tapped.
  const quietly = () => navigator.geolocation?.getCurrentPosition(
    (pos) => fix([pos.coords.longitude, pos.coords.latitude]), () => {}, { maximumAge: GPS_MAX_AGE, timeout: 8000 },
  );
  navigator.permissions?.query({ name: "geolocation" }).then((status) => {
    if (status.state === "granted") quietly();
    status.onchange = () => { if (status.state === "granted") quietly(); };
  }).catch(() => {});

  refresh(true);
  return { refresh };
}
