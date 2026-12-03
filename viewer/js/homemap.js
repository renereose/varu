// The real map behind the start page's "Nearest shelter" card. It is a
// picture: nothing to drag or press, and its code loads only after the page
// has drawn. If the map cannot start, the plain land colour stays.

import { isDark } from "./common.js";

const CITY_ZOOM = 14;
const CLUSTER_M = 1500; // the picture opens where the most shelters are within this of each other
const FIT_TOP = 48; // clear space above the points
const FIT_SIDE = 32;
const FIT_GAP = 24; // clear space between the points and the card
const FIT_MIN_HEIGHT = 120; // less room than this above a card: just centre on the trip
const FIT_MAX_ZOOM = 17;
const CENTRE_ZOOM = 16;
const PIN = '<svg viewBox="0 0 24 32" aria-hidden="true"><path d="M12 0C5.4 0 0 5.4 0 12c0 9 12 20 12 20s12-11 12-20C24 5.4 18.6 0 12 0z"/><circle cx="12" cy="12" r="4.5"/></svg>';

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const empty = { type: "FeatureCollection", features: [] };

function loadScript(src) {
  return new Promise((resolve, reject) => {
    document.head.append(Object.assign(document.createElement("script"), { src, onload: resolve, onerror: reject }));
  });
}
function loadStyle(href) {
  return new Promise((resolve, reject) => {
    document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href, onload: resolve, onerror: reject }));
  });
}

// The shelter with the most other shelters near it, so the picture opens on several of them.
function busiest(features) {
  const points = features.filter((f) => f.geometry?.type === "Point").map((f) => f.geometry.coordinates);
  let best = null;
  let most = -1;
  for (const [x, y] of points) {
    const k = Math.cos((y * Math.PI) / 180);
    // Flat-earth distance, fine within a city.
    const near = points.filter(([lon, lat]) => Math.hypot((lon - x) * k, lat - y) * 111320 <= CLUSTER_M).length;
    if (near > most) { most = near; best = [x, y]; }
  }
  return best;
}

/** Starts the map in `canvas` once the browser is idle, inside `frame` (the picture's box) and
 *  clear of `card`. Returns { shelters(features), trip({ from, to, line }) }, which can be called
 *  at any time: the map draws what it has been given when it is ready. */
export function startHomeMap({ frame, canvas, card, manifest, lang }) {
  const mapInfo = manifest.map;
  const bounds = mapInfo?.bounds;
  const center = mapInfo?.center ?? (bounds && [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2]);
  let places = empty;
  let route = null; // { from, to, line }
  let at = center; // where the picture opens: the country's centre, then the busiest spot for shelters
  let draw = () => {};
  let place = () => {};
  if (!mapInfo?.file || !center) return { shelters() {}, trip() {} };

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  // The same absolute base the map page uses, for sprites and glyphs read in a worker.
  const base = new URL("./", document.baseURI).href;
  const launch = async () => {
    const [maplibregl, { setUpBasemap }] = await Promise.all([
      import("../vendor/maplibre-gl.mjs"),
      import("./basemap.js"),
      loadStyle("vendor/maplibre-gl.css"),
      globalThis.pmtiles ? null : loadScript("vendor/pmtiles.js"),
    ]);
    const buildStyle = setUpBasemap(maplibregl, { manifest, mapInfo, lang, base });
    const map = new maplibregl.Map({
      container: canvas,
      style: buildStyle(isDark()),
      center: at,
      zoom: CITY_ZOOM,
      padding: clearOfCard(0, 0, 0),
      maxZoom: 19,
      interactive: false,
      attributionControl: { compact: true },
      fadeDuration: 0,
    });
    const markers = [];
    window.varuHomeMap = map; // handy when poking at the picture from the browser console

    // Everything the picture shows beyond the basemap; a new basemap style drops
    // it, so it is drawn again whenever the style is ready.
    function paint() {
      for (const marker of markers.splice(0)) marker.remove();
      for (const id of ["trip-line", "shelters-circle"]) if (map.getLayer(id)) map.removeLayer(id);
      for (const id of ["trip", "shelters"]) if (map.getSource(id)) map.removeSource(id);
      const dark = isDark();
      map.addSource("shelters", { type: "geojson", data: places });
      map.addSource("trip", { type: "geojson", data: route?.line ? { type: "Feature", geometry: route.line } : empty });
      // Under the basemap's labels, so street names stay readable.
      const beforeId = map.getStyle().layers.find((layer) => layer.type === "symbol")?.id;
      map.addLayer({
        id: "trip-line", type: "line", source: "trip",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": css("--green-text"),
          "line-width": ["interpolate", ["linear"], ["zoom"], 8, 3.5, 16, 6],
          "line-dasharray": [0.1, 2],
        },
      }, beforeId);
      map.addLayer({
        id: "shelters-circle", type: "circle", source: "shelters",
        paint: {
          "circle-color": css("--disc-shelter"),
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, 2.5, 10, 5, 15, 8],
          "circle-stroke-color": dark ? "#f5f5f7" : "#ffffff",
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 5, 0.5, 12, 1.5],
        },
      });
      if (!route) return;
      const here = Object.assign(document.createElement("div"), { className: "hero-here" });
      const pin = Object.assign(document.createElement("div"), { className: "hero-pin", innerHTML: PIN });
      markers.push(
        new maplibregl.Marker({ element: here }).setLngLat(route.from).addTo(map),
        new maplibregl.Marker({ element: pin, anchor: "bottom" }).setLngLat(route.to).addTo(map));
    }

    // The card is measured when it is needed: beside the points on a wide screen, below them on a phone.
    function clearOfCard(top, side, gap) {
      const box = frame.getBoundingClientRect();
      const cardBox = card.getBoundingClientRect();
      const padding = { top, right: side, bottom: top ? side : 0, left: side };
      if (!card.hidden) {
        if (cardBox.width > box.width * 0.7) padding.bottom = box.bottom - cardBox.top + gap;
        else padding.left = cardBox.right - box.left + gap;
      }
      return padding;
    }
    // Both ends of the trip in view, or the opening spot in the middle of what the card leaves.
    place = (animate) => {
      if (!route) return map.jumpTo({ center: at, zoom: CITY_ZOOM, padding: clearOfCard(0, 0, 0) });
      const padding = clearOfCard(FIT_TOP, FIT_SIDE, FIT_GAP);
      // A padding left on the map from the opening view would be counted twice by the fit.
      map.setPadding({ top: 0, right: 0, bottom: 0, left: 0 });
      const duration = animate && !reduced.matches ? 600 : 0;
      if (frame.getBoundingClientRect().height - padding.top - padding.bottom < FIT_MIN_HEIGHT) {
        const middle = [(route.from[0] + route.to[0]) / 2, (route.from[1] + route.to[1]) / 2];
        return map.easeTo({ center: middle, zoom: CENTRE_ZOOM, padding: { top: 0, right: 0, bottom: padding.bottom, left: 0 }, duration });
      }
      const view = new maplibregl.LngLatBounds(route.from, route.from).extend(route.to);
      for (const point of route.line?.coordinates ?? []) view.extend(point);
      map.fitBounds(view, { padding, maxZoom: FIT_MAX_ZOOM, duration });
    };

    let styled = false;
    let keepView = false; // a new colour scheme redraws the picture but does not move it
    draw = (refit) => {
      if (!styled) return;
      paint();
      if (refit) place(true);
    };
    map.on("style.load", () => {
      styled = true;
      draw(!keepView);
      keepView = false;
    });
    document.addEventListener("varu-theme", () => {
      styled = false;
      keepView = true;
      map.setStyle(buildStyle(isDark()), { diff: false });
    });
    // The card and the picture change size together; keep both ends clear of it.
    let resizing = 0;
    new ResizeObserver(() => {
      clearTimeout(resizing);
      resizing = setTimeout(() => place(false), 150);
    }).observe(frame);
    // A tile or glyph that does not load leaves a gap in a picture, not a message.
    map.on("error", () => {});
  };

  // Nothing here may make the page slower to show or louder when it fails: it
  // starts once the page has loaded and drawn, and then when the browser is idle.
  const idle = window.requestIdleCallback ?? ((run) => setTimeout(run, 200));
  const run = () => launch().catch(() => { canvas.replaceChildren(); });
  const start = () => requestAnimationFrame(() => setTimeout(() => idle(run, { timeout: 2000 }), 0));
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });

  return {
    shelters(features) {
      places = { type: "FeatureCollection", features };
      at = busiest(features) ?? center;
      if (!route) place(false);
      draw(false);
    },
    trip(next) {
      route = next;
      draw(true);
    },
  };
}
