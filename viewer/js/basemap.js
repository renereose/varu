// The basemap the map page and the start page's picture share: the pmtiles
// protocol, the sources from the manifest's map, and the light or dark style.

import { layersFor } from "./mapstyle.js";

export const SOURCE = "basemap";
const OVERVIEW_ZOOM = 12; // matches overviewZoom in installer/pmtiles.go

/** Registers the pmtiles protocol and returns buildStyle(dark), the style for the map `mapInfo` describes.
 *  `base` is the absolute URL of the app: MapLibre resolves sprites and glyphs in a worker,
 *  where relative paths have no page to be relative to. `pmtiles` is a global from vendor/pmtiles.js. */
export function setUpBasemap(maplibregl, { manifest, mapInfo, lang, base }) {
  const protocol = new globalThis.pmtiles.Protocol();
  maplibregl.addProtocol("pmtiles", protocol.tile);

  const sources = {
    [SOURCE]: {
      type: "vector",
      url: `pmtiles://${base}${mapInfo.file}`,
      attribution: "© OpenStreetMap contributors · Protomaps",
    },
  };

  // The basemap in light or dark: its colours are the design's, not an invert.
  return function buildStyle(dark) {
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
  };
}
