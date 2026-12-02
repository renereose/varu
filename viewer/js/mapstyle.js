// The basemap's colours: Protomaps' light flavour on paper, and a dark flavour
// tuned to the design's dark map table (never a CSS invert of the light tiles).

import { layers as basemapLayers, namedFlavor } from "../vendor/basemaps.mjs";

const LIGHT = { background: "#edebe7" };

const LAND = "#1e1e20";
const URBAN = "#232323";
const GREEN = "#18402f";
const MINOR_ROAD = "#2c2c2e";
const MAJOR_ROAD = "#3a3a3c";
const CASING = "#101010";
const LABEL = "#e5e5ea";
const LABEL_MINOR = "#8e8e93";
const HALO = "#000000b3";

const DARK = {
  background: LAND,
  earth: LAND,
  park_a: GREEN, park_b: GREEN, wood_a: GREEN, wood_b: GREEN, scrub_a: GREEN, scrub_b: GREEN,
  hospital: URBAN, industrial: URBAN, school: URBAN, pedestrian: URBAN, sand: URBAN, beach: URBAN,
  aerodrome: URBAN, zoo: URBAN, military: URBAN, glacier: URBAN, runway: MINOR_ROAD,
  water: "#12343c",
  buildings: "#282624",
  pier: MINOR_ROAD,
  other: MINOR_ROAD, minor_service: MINOR_ROAD, minor_a: MINOR_ROAD, minor_b: MINOR_ROAD, link: MINOR_ROAD,
  bridges_other: MINOR_ROAD, bridges_minor: MINOR_ROAD, bridges_link: MINOR_ROAD,
  tunnel_other: MINOR_ROAD, tunnel_minor: MINOR_ROAD, tunnel_link: MINOR_ROAD, tunnel_major: MAJOR_ROAD, tunnel_highway: MAJOR_ROAD,
  major: MAJOR_ROAD, highway: MAJOR_ROAD, bridges_major: MAJOR_ROAD, bridges_highway: MAJOR_ROAD,
  minor_service_casing: LAND, minor_casing: LAND, link_casing: LAND,
  tunnel_other_casing: LAND, tunnel_minor_casing: LAND, tunnel_link_casing: LAND,
  tunnel_major_casing: CASING, tunnel_highway_casing: CASING,
  major_casing_early: CASING, major_casing_late: CASING, highway_casing_early: CASING, highway_casing_late: CASING,
  bridges_other_casing: LAND, bridges_minor_casing: LAND, bridges_link_casing: LAND,
  bridges_major_casing: CASING, bridges_highway_casing: CASING,
  railway: MAJOR_ROAD,
  boundaries: "#48484a",
  roads_label_minor: LABEL, roads_label_major: LABEL, roads_label_minor_halo: HALO, roads_label_major_halo: HALO,
  city_label: LABEL, state_label: LABEL, country_label: LABEL,
  city_label_halo: HALO, state_label_halo: HALO,
  subplace_label: LABEL_MINOR, subplace_label_halo: HALO,
  ocean_label: LABEL_MINOR, address_label: LABEL_MINOR, address_label_halo: HALO,
  pois: {
    blue: LABEL_MINOR, green: LABEL_MINOR, lapis: LABEL_MINOR, pink: LABEL_MINOR,
    red: LABEL_MINOR, slategray: LABEL_MINOR, tangerine: LABEL_MINOR, turquoise: LABEL_MINOR,
  },
  landcover: {
    grassland: GREEN, barren: URBAN, urban_area: URBAN, farmland: GREEN, glacier: URBAN, scrub: GREEN, forest: GREEN,
  },
};

/** The colours of the light or the dark basemap. */
export function flavor(dark) {
  return { ...namedFlavor(dark ? "dark" : "light"), ...(dark ? DARK : LIGHT) };
}

/** The basemap's layers for `source`, drawn in the light or dark flavour. */
export function layersFor(source, dark, options) {
  const layers = basemapLayers(source, flavor(dark), options);
  if (!dark) return layers;
  // What a colour alone cannot say: solid buildings and rail, a wider label halo.
  return layers.map((layer) => {
    if (layer.id === "buildings") return { ...layer, paint: { ...layer.paint, "fill-opacity": 1 } };
    if (layer.id === "roads_rail") return { ...layer, paint: { ...layer.paint, "line-opacity": 1 } };
    if (layer.type === "symbol" && layer.paint?.["text-halo-width"]) {
      return { ...layer, paint: { ...layer.paint, "text-halo-width": 1.5 } };
    }
    return layer;
  });
}
