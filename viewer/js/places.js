// Saved places: the places that matter in an emergency (home, where the family
// meets, a well ...). They live in this browser's localStorage under
// "varu.places", like the plan, and nowhere else. The map saves and shows them;
// My plan links two of them as its meeting places and prints them all.

import { t } from "./common.js";
import { PLAN_KEY, readJson } from "./guide-data.js";

const PLACES_KEY = "varu.places";
const WATER_LAYERS = ["water", "spring"];
const SHELTERS = ["shelter", "shelter-osm", "shelter-helsinki", "protection"];
const SAME_M = 1; // a card's place counts as saved when it is this close to a saved one

/** Each kind of place, with its icon. */
export const KINDS = {
  home: "house", meet: "users", family: "heart", stay: "bed", water: "droplet", supplies: "package", other: "pin",
};
/** What a place has, with its icon. */
export const HAS = {
  water: "droplets", heat: "flame", power: "zap", food: "utensils", firstaid: "briefcase-medical", fuel: "fuel",
};

const text = (value) => (typeof value === "string" ? value : "");
const object = (value) => value && typeof value === "object" && !Array.isArray(value);

function clean(entry) {
  if (!object(entry) || typeof entry.name !== "string" || !Number.isFinite(entry.lon) || !Number.isFinite(entry.lat)) return null;
  const contact = object(entry.contact) ? entry.contact : {};
  return {
    id: text(entry.id) || newId(),
    name: entry.name,
    kind: Object.hasOwn(KINDS, entry.kind) ? entry.kind : "other",
    lon: entry.lon,
    lat: entry.lat,
    address: text(entry.address),
    notes: text(entry.notes),
    contact: { name: text(contact.name), phone: text(contact.phone) },
    has: Array.isArray(entry.has) ? entry.has.filter((id) => Object.hasOwn(HAS, id)) : [],
    updated: text(entry.updated),
  };
}

export function newId() {
  // A page on plain HTTP (a drive shared on the network) has no randomUUID.
  return globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
}

export function loadPlaces() {
  const raw = readJson(PLACES_KEY, []);
  return (Array.isArray(raw) ? raw : []).map(clean).filter(Boolean);
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

const changed = () => window.dispatchEvent(new Event("varu-places"));

/** Adds the place, or replaces the one with its id. False when this browser will not keep it. */
export function savePlace(place) {
  const entry = clean({ ...place, updated: new Date().toISOString() });
  if (!entry) return false;
  const all = loadPlaces();
  const at = all.findIndex((p) => p.id === entry.id);
  if (at < 0) all.push(entry); else all[at] = entry;
  if (!write(PLACES_KEY, all)) return false;
  changed();
  return true;
}

// ---------- The plan's two meeting places ----------

function readPlan() {
  const plan = readJson(PLAN_KEY, {});
  return object(plan) ? plan : {};
}

/** The ids of the places the plan meets at: { near, far }. */
export function planRoles() {
  const plan = readPlan();
  return { near: text(plan.nearPlace), far: text(plan.farPlace) };
}

/** "near", "far" or null: the plan's use of a place. */
export function roleOf(id) {
  const roles = planRoles();
  return roles.near === id ? "near" : roles.far === id ? "far" : null;
}

/** Sets which meeting places a place is for. A place holds one role, and a role one place. */
export function setRoles(id, { near, far }) {
  const plan = readPlan();
  const mine = near ? "nearPlace" : far ? "farPlace" : null;
  if (plan.nearPlace === id) delete plan.nearPlace;
  if (plan.farPlace === id) delete plan.farPlace;
  if (mine) plan[mine] = id;
  const ok = write(PLAN_KEY, plan);
  if (ok) changed();
  return ok;
}

/** Takes a place away. The plan keeps what it said as typed text, so the paper plan loses nothing. */
export function removePlace(id) {
  const all = loadPlaces();
  const gone = all.find((p) => p.id === id);
  if (!gone) return true;
  const plan = readPlan();
  let planChanged = false;
  for (const [link, field] of [["nearPlace", "near"], ["farPlace", "far"]]) {
    if (plan[link] !== id) continue;
    plan[field] = `${gone.name}, ${gone.address || coords(gone)}`;
    delete plan[link];
    planChanged = true;
  }
  if (planChanged && !write(PLAN_KEY, plan)) return false;
  if (!write(PLACES_KEY, all.filter((p) => p.id !== id))) return false;
  changed();
  return true;
}

// ---------- Words and order ----------

/** "59.43871° N, 24.79105° E" */
export function coords({ lon, lat }) {
  return `${Math.abs(lat).toFixed(5)}° ${lat < 0 ? "S" : "N"}, ${Math.abs(lon).toFixed(5)}° ${lon < 0 ? "W" : "E"}`;
}

export const kindLabel = (lang, kind) => t(lang, `spKind_${Object.hasOwn(KINDS, kind) ? kind : "other"}`);
export const hasLabel = (lang, id) => t(lang, `spHas_${id}`);

// Metres between two [lon, lat] points, close enough for "is this the same spot".
function crow([lon1, lat1], [lon2, lat2]) {
  const k = Math.PI / 180;
  const dx = (lon2 - lon1) * k * Math.cos(((lat1 + lat2) / 2) * k);
  return 6371000 * Math.hypot(dx, (lat2 - lat1) * k);
}

/** The saved place at this point (within about a metre), if any. */
export function placeAt([lon, lat]) {
  return loadPlaces().find((p) => crow([p.lon, p.lat], [lon, lat]) <= SAME_M) ?? null;
}

/** Home first, then the plan's meeting places, then nearest (when `here` is known) or by name. */
export function sortPlaces(places, lang, here = null) {
  const roles = planRoles();
  const rank = (p) => (p.kind === "home" ? 0 : p.id === roles.near ? 1 : p.id === roles.far ? 2 : 3);
  return [...places].sort((a, b) => rank(a) - rank(b)
    || (here ? crow(here, [a.lon, a.lat]) - crow(here, [b.lon, b.lat]) : 0)
    || a.name.localeCompare(b.name, lang));
}

/** The line under a place's name: its role in the plan, else its address, else its kind. */
export function subtitle(lang, place) {
  const role = roleOf(place.id);
  if (role) return t(lang, role === "near" ? "planMeetNear" : "planMeetFar");
  return place.address || kindLabel(lang, place.kind);
}

/** The kind a place of this map layer most likely is. */
export function guessKind(layerId) {
  if (WATER_LAYERS.includes(layerId)) return "water";
  if (SHELTERS.includes(layerId)) return "stay";
  return "other";
}
