// How the map draws its layers: dots when zoomed out, a coloured disc with the
// layer's symbol from zoom 13, and the name from zoom 14. A tap picks the
// nearest marker within 22 px, so a finger finds a small dot.

import { isDark } from "./common.js";
import { icon } from "./icons.js";
import { POI_ICONS, poiColor } from "./poi-meta.js";

const LABEL_FONT = ["Noto Sans Medium"];
const DISC_ZOOM = 13;
const NAME_ZOOM = 14;
const HIT = 22; // half the 44 px tap target
const SIZE = 28; // the disc
const RING = 2;
const ROOM = 8; // around the ring, for the shadow
const SCALE = 2; // the image is drawn at twice the size, for sharp screens

// Labels within this many degrees (about 2 m) of the picked place are its own.
const SAME_SPOT = 2e-5;

const cssValue = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const names = (poi) => ({
  source: `poi-${poi.id}`, circle: `poi-${poi.id}-circle`, disc: `poi-${poi.id}-disc`, label: `poi-${poi.id}-label`, image: `poi-${poi.id}`,
});

// The layer's symbol, white, as a picture the canvas can draw.
async function symbol(poi) {
  const name = POI_ICONS[poi.id];
  if (!name) return null;
  const inner = icon(name).innerHTML;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  return img;
}

// The disc as pixels for map.addImage: colour, white ring, white symbol, soft shadow.
async function renderDisc(poi) {
  const size = SIZE + 2 * RING + 2 * ROOM;
  const canvas = Object.assign(document.createElement("canvas"), { width: size * SCALE, height: size * SCALE });
  const ctx = canvas.getContext("2d");
  ctx.scale(SCALE, SCALE);
  const c = size / 2;
  ctx.shadowColor = "#00000047";
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(c, c, SIZE / 2 + RING, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.fillStyle = poiColor(poi);
  ctx.beginPath();
  ctx.arc(c, c, SIZE / 2, 0, Math.PI * 2);
  ctx.fill();
  const img = await symbol(poi);
  if (img) ctx.drawImage(img, c - 7.5, c - 7.5, 15, 15);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/** { setVisible(poi, on), pause(), styleLoaded() }: draws each layer's places on `map`.
 *  onPick(poi, feature) hears a tap on a marker, `lang` picks the names. */
export function setUpMarkers(map, { lang, onPick }) {
  const want = new Map(); // layer id -> { poi, on }: should it show
  const adding = new Set();
  let ready = false; // the basemap's style is loaded, so layers can be added
  let generation = 0; // a new style drops everything; a slow draw for the old one gives up
  let picked = null; // { name, lngLat }: the place a pin stands on, which names itself

  // Every label but the picked place's own.
  function labelFilter() {
    if (!picked) return null;
    const [x, y] = picked.lngLat;
    const spot = { type: "Polygon", coordinates: [[[x - SAME_SPOT, y - SAME_SPOT], [x + SAME_SPOT, y - SAME_SPOT], [x + SAME_SPOT, y + SAME_SPOT], [x - SAME_SPOT, y + SAME_SPOT], [x - SAME_SPOT, y - SAME_SPOT]]] };
    return ["any", ["!=", ["get", "name"], picked.name], ["!", ["within", spot]]];
  }

  async function add(poi) {
    const own = names(poi);
    if (adding.has(poi.id) || map.getSource(own.source)) return;
    const gen = generation;
    adding.add(poi.id);
    let data;
    try {
      data = map.hasImage(own.image) ? null : await renderDisc(poi);
    } catch {
      data = null; // the dots still work without the symbol
    } finally {
      adding.delete(poi.id);
    }
    if (gen !== generation || !want.get(poi.id)?.on || map.getSource(own.source)) return;
    if (data) map.addImage(own.image, data, { pixelRatio: SCALE });
    const dark = isDark();
    // Loaded on first use so an unused layer costs nothing.
    map.addSource(own.source, { type: "geojson", data: `page://${poi.file}` });
    map.addLayer({
      id: own.circle,
      type: "circle",
      source: own.source,
      maxzoom: DISC_ZOOM,
      paint: {
        "circle-color": poiColor(poi),
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, 2.5, 10, 5],
        // The ring keeps a dot readable on any ground.
        "circle-stroke-color": dark ? "#f5f5f7" : "#ffffff",
        "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 5, 0.5, 10, 1.5],
      },
    });
    map.addLayer({
      id: own.disc,
      type: "symbol",
      source: own.source,
      minzoom: DISC_ZOOM,
      layout: { "icon-image": own.image, "icon-allow-overlap": true, "icon-ignore-placement": true },
    });
    map.addLayer({
      id: own.label,
      type: "symbol",
      source: own.source,
      minzoom: NAME_ZOOM,
      layout: {
        "text-field": ["coalesce", ["get", `name:${lang}`], ["get", "name"], ""],
        "text-font": LABEL_FONT,
        "text-size": 12,
        "text-offset": [0, 1.7],
        "text-anchor": "top",
        "text-optional": true,
      },
      paint: {
        "text-color": cssValue("--text-primary"),
        "text-halo-color": dark ? "#000000b3" : "#ffffffe6",
        "text-halo-width": 1.5,
      },
      ...(picked && { filter: labelFilter() }),
    });
  }

  // The marker nearest to a point, within the tap target.
  function hit(point) {
    // Read from the map itself: a style that loads again can keep the layers it already had.
    const byLayer = new Map();
    for (const { poi, on } of want.values()) {
      const own = names(poi);
      if (on) for (const id of [own.circle, own.disc]) if (map.getLayer(id)) byLayer.set(id, poi);
    }
    const layers = [...byLayer.keys()].filter((id) => map.getLayoutProperty(id, "visibility") !== "none");
    if (!ready || !layers.length) return null;
    const found = map.queryRenderedFeatures([[point.x - HIT, point.y - HIT], [point.x + HIT, point.y + HIT]], { layers });
    let best = null;
    for (const feature of found) {
      if (feature.geometry?.type !== "Point") continue;
      const at = map.project(feature.geometry.coordinates);
      const away = Math.hypot(at.x - point.x, at.y - point.y);
      if (!best || away < best.away) best = { away, feature, poi: byLayer.get(feature.layer.id) };
    }
    return best;
  }

  map.on("click", (event) => {
    const picked = hit(event.point);
    if (picked) onPick(picked.poi, picked.feature);
  });
  map.on("mousemove", (event) => { map.getCanvas().style.cursor = hit(event.point) ? "pointer" : ""; });

  return {
    // A pin with the place's name stands on `lngLat`: its layer does not name it again. No name gives the label back.
    namedByPin(name, lngLat) {
      picked = name && lngLat ? { name, lngLat } : null;
      for (const { poi } of want.values()) {
        const id = names(poi).label;
        if (map.getLayer(id)) map.setFilter(id, labelFilter());
      }
    },

    setVisible(poi, on) {
      want.set(poi.id, { poi, on });
      if (!ready) return; // styleLoaded() draws the ones that are on
      const own = names(poi);
      if (!map.getSource(own.source)) {
        if (on) add(poi);
        return;
      }
      const visibility = on ? "visible" : "none";
      for (const id of [own.circle, own.disc, own.label]) map.setLayoutProperty(id, "visibility", visibility);
    },

    // A new basemap style is on its way: nothing can be added until it is loaded.
    pause() {
      ready = false;
      generation++;
    },

    // The style is loaded (the first one, or after light and dark swap): the places that are on draw again.
    styleLoaded() {
      ready = true;
      generation++;
      for (const { poi, on } of want.values()) if (on) add(poi);
    },
  };
}
