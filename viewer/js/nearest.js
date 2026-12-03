// The closest place of a layer and how long it takes to walk there: what the
// map's "Nearest to you" list and the start page's "Nearby" tiles both say.
// No map code in here, so the start page can use it without loading the map.

import { placeOf } from "./poi-meta.js";

const WALK_MS = 1.25; // metres per second on foot, for an estimate without a route
const DETOUR = 1.3; // a road is longer than the crow flies
const ROUTE_WAIT_MS = 3000;

// Metres between two [lon, lat] points.
export function metres([lon1, lat1], [lon2, lat2]) {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(a));
}

/** The closest point of a layer's GeoJSON to `here` as { place, metres, seconds }, by an estimate on foot; null for an empty layer. */
export function closestPlace(here, data, lang) {
  let best = null;
  for (const f of data?.features ?? []) {
    if (f.geometry?.type !== "Point") continue;
    const away = metres(here, f.geometry.coordinates);
    if (!best || away < best.metres) best = { f, metres: away };
  }
  if (!best) return null;
  return {
    place: placeOf(best.f, lang),
    metres: best.metres * DETOUR,
    seconds: (best.metres * DETOUR) / WALK_MS,
  };
}

/** The road's own distance and time for `item`, when it can say within a moment; otherwise the estimate stays. */
export async function byRoad(here, item) {
  const point = ([lon, lat]) => `${lat.toFixed(6)},${lon.toFixed(6)}`;
  const stop = new AbortController();
  const timeout = setTimeout(() => stop.abort(), ROUTE_WAIT_MS);
  try {
    const res = await fetch(`api/route?from=${point(here)}&to=${point(item.place.lngLat)}&mode=foot`, { signal: stop.signal });
    const p = res.ok ? (await res.json()).properties : null;
    if (p) Object.assign(item, { metres: p.distance_m, seconds: p.duration_s });
  } catch { /* the estimate stays */ } finally {
    clearTimeout(timeout);
  }
}
