// What the map's layers (shelters, hospitals, water ...) look like and how
// they group: shared by the map's markers, the Layers sheet and the Nearest list.

import { pick, t } from "./common.js";
import { icon } from "./icons.js";

// Each layer's icon, by its id in the region file.
export const POI_ICONS = {
  shelter: "shield", "shelter-osm": "shield", "shelter-helsinki": "shield", protection: "shield", hospital: "hospital", pharmacy: "pill",
  water: "droplet", spring: "droplets", clinic: "stethoscope", fuel: "fuel", food: "shopping-basket", police: "badge", rescue: "flame", border: "flag",
};

// The colour token of each layer's disc and marker; they have lifted values in dark.
const DISC = {
  shelter: "--disc-shelter", "shelter-helsinki": "--disc-shelter", "shelter-osm": "--disc-shelter-osm", protection: "--disc-shelter-osm",
  hospital: "--disc-hospital", clinic: "--disc-clinic", pharmacy: "--disc-pharmacy", water: "--disc-water", spring: "--disc-spring",
  fuel: "--disc-fuel", food: "--disc-grocery", police: "--disc-police", rescue: "--disc-rescue", border: "--disc-border",
};

// The Layers sheet's groups, in order; a layer not named here goes to "Other".
export const GROUPS = [
  { key: "groupSafety", ids: ["shelter", "shelter-helsinki", "shelter-osm", "protection", "police", "rescue"] },
  { key: "groupHealth", ids: ["hospital", "pharmacy", "clinic"] },
  { key: "groupFood", ids: ["water", "spring", "food"] },
  { key: "groupTravel", ids: ["fuel", "border"] },
];

const cssValue = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** A layer's colour as CSS (for the page) and as a value (for the map, which cannot read variables). */
export const poiCss = (poi) => (DISC[poi.id] ? `var(${DISC[poi.id]})` : poi.color);
export const poiColor = (poi) => (DISC[poi.id] ? cssValue(DISC[poi.id]) || poi.color : poi.color);

/** A coloured disc with the layer's icon, as in the design's lists and on the map. */
export function disc(poi, size) {
  const el = Object.assign(document.createElement("span"), { className: "disc" });
  el.style.setProperty("--size", `${size}px`);
  el.style.background = poiCss(poi);
  if (POI_ICONS[poi.id]) el.append(icon(POI_ICONS[poi.id]));
  return el;
}

/** The layers in the sheet's order: group by group, as listed in the group, then the rest. */
export function sheetOrder(pois) {
  const known = GROUPS.flatMap((g) => g.ids);
  return [...GROUPS.flatMap((g) => g.ids.map((id) => pois.find((p) => p.id === id))), ...pois.filter((p) => !known.includes(p.id))]
    .filter(Boolean);
}

/** One place of this layer, in words: "Pharmacy". Without a word of its own, the layer's name. */
export function typeLabel(lang, poi) {
  const key = `poiType_${poi.id.startsWith("shelter") ? "shelter" : poi.id}`;
  const word = t(lang, key);
  return word === key ? pick(lang, poi.label) || poi.id : word;
}

// "Nearest to you" always lists these, and any other layer that is switched on.
export const NEAREST_ALWAYS = ["shelter", "hospital", "water", "pharmacy"];

/** A GeoJSON point of a layer as a place: { lngLat, name, address, props }. */
export function placeOf(feature, lang) {
  const p = feature.properties ?? {};
  const street = [p["addr:street"], p["addr:housenumber"]].filter(Boolean).join(" ");
  return {
    lngLat: feature.geometry.coordinates,
    name: p[`name:${lang}`] || p.name || "",
    address: [street, p["addr:city"]].filter(Boolean).join(", "),
    props: p,
  };
}
