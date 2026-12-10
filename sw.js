// The web app's service worker. Under app/ it answers every request with
// the launcher itself (varu.wasm, launcher/wasm.go), reading the drive the
// install page saved in the browser's private storage (OPFS, folder
// "drive"); several countries saved there make one drive (oneDrive).
// Everything else here is the website and the install page (install/), kept
// for offline.
//
// Registered for live/ instead (live/index.html), it is the online Varu:
// the same launcher reading the site's own data/ over the network, a piece
// at a time, with nothing saved. live/<region>/ is that country; anything
// else under live/ goes to the first country's. One country runs at a time.

importScripts("wasm_exec.js");

const SHELL = "varu-shell-v5";
// The launcher compiled to WebAssembly, gzipped, kept for the online Varu
// (both registrations share the origin's caches, so neither may delete it).
const ENGINE = "varu-engine";
// The site's own pages, scripts, styles, fonts and photos, so the website and
// the install page open without the internet once visited. (The photos at
// other sizes are kept when a page asks for them: see shell below.)
const SHELL_FILES = [
  "./", "et/", "lv/", "lt/", "fi/", "install/", "site.js", "landing.js", "install/install.js", "install/strings.js", "download.js", "update.js",
  "css/tokens.css", "css/site.css", "css/landing.css", "css/install.css",
  "fonts/Inter.woff2", "fonts/InterTight-SemiBold.woff2",
  "img/books-640.webp", "img/books-1264.webp", "img/fridge-640.webp", "img/fridge-1086.webp", "img/usb-500.webp", "img/usb-1000.webp",
  "img/map-hero-light-1120.webp", "img/map-hero-light-2240.webp", "img/map-hero-dark-1120.webp", "img/map-hero-dark-2240.webp",
  "img/map-tile-light-360.webp", "img/map-tile-light-720.webp", "img/map-tile-dark-360.webp", "img/map-tile-dark-720.webp",
  "img/map-hero-m-light-560.webp", "img/map-hero-m-light-840.webp", "img/map-hero-m-dark-560.webp", "img/map-hero-m-dark-840.webp",
  "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-maskable.png", "apple-touch-icon.png",
];
const scope = new URL(self.registration.scope).pathname; // "/varu/", or "/varu/live/"
const LIVE = scope.endsWith("/live/");
const SITE = LIVE ? scope.slice(0, -"live/".length) : scope;

// A new version waits until the pages let it take over ("takeOver"
// below). Taking over while a page is loading is not safe: the browser
// stops the old version as soon as it is idle for a moment, and a request
// that reaches it just then is never answered (in Chrome the page hangs).
// The first version has nothing to wait for.
self.addEventListener("install", (event) => {
  if (LIVE) return;
  event.waitUntil(caches.open(SHELL).then((cache) => cache.addAll(SHELL_FILES)));
});
self.addEventListener("activate", (event) => {
  if (LIVE) return event.waitUntil(self.clients.claim());
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== ENGINE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== location.origin || !url.pathname.startsWith(scope)) return;
  if (LIVE) event.respondWith(live(event.request, url));
  else if (url.pathname.startsWith(`${scope}app/`)) event.respondWith(app(event.request, url, null));
  else if (event.request.method === "GET" && !url.pathname.startsWith(`${scope}data/`)) event.respondWith(shell(event.request));
});

// The website and the install page: the network when there is one, else the saved copy.
async function shell(request) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(request);
    if (res.ok && new URL(request.url).search === "") cache.put(request, res.clone());
    return res;
  } catch {
    return (await cache.match(request, { ignoreSearch: true })) ?? Response.error();
  }
}

// Varu online: live/<region>/ for each country in data/regions.json.
let regions = null;
let engineInfo = null; // the shared gzipped launcher: { file, hash, size }, if the site has one
async function live(request, url) {
  let list;
  try {
    const all = await (regions ??= retry(`${SITE}data/regions.json`, { cache: "no-cache" }, "regions.json").then((res) => res.json()));
    list = all.regions;
    engineInfo = all.engine ?? null;
  } catch (err) {
    regions = null;
    return failed(request, err);
  }
  const rest = url.pathname.slice(scope.length);
  const first = rest.split("/")[0];
  // live/, and links from before there were countries: the country whose
  // language the browser speaks, else the first one.
  if (!list.some((r) => r.id === first)) {
    const own = (self.navigator.languages ?? []).map((l) => list.find((r) => r.languages?.[0] === l.slice(0, 2))).find(Boolean);
    return Response.redirect(new URL(`${scope}${(own ?? list[0]).id}/${rest}${url.search}`, location.href).href, 302);
  }
  if (rest === first) return Response.redirect(new URL(`${scope}${first}/${url.search}`, location.href).href, 302);
  return app(request, url, first);
}

// GitHub Pages now and then answers 503 when asked quickly, and a phone's
// connection drops for a moment: try again, four times in all. Offline,
// there is no point.
async function retry(url, init, name) {
  for (let tries = 1; ; tries++) {
    const res = await fetch(url, init).catch((err) => { if (tries === 4 || !self.navigator.onLine) throw err; });
    if (res?.ok) return res;
    await res?.body?.cancel(); // else it holds the connection
    if (res && (tries === 4 || (res.status < 500 && res.status !== 429))) throw new Error(`${res.status} for ${name}`);
    await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** tries));
  }
}

// Varu online could not start: for a page, a page in the browser's
// language that says so, tries again when the connection is back, and
// points to the install page; for anything else, the reason.
const FAILED = {
  en: ["Varu could not start", "Varu online needs an internet connection. Check it and try again.", "Try again", "Install Varu to use it without the internet"],
  et: ["Varu ei käivitunud", "Varu veebis vajab internetiühendust. Kontrolli ühendust ja proovi uuesti.", "Proovi uuesti", "Paigalda Varu, et kasutada seda ilma internetita"],
  lv: ["Varu neizdevās palaist", "Varu tiešsaistē ir vajadzīgs interneta savienojums. Pārbaudiet to un mēģiniet vēlreiz.", "Mēģināt vēlreiz", "Instalējiet Varu, lai to lietotu bez interneta"],
  lt: ["Varu nepavyko paleisti", "Varu internete reikia interneto ryšio. Patikrinkite jį ir bandykite dar kartą.", "Bandyti dar kartą", "Įdiekite Varu, kad naudotumėte be interneto"],
  fi: ["Varu ei käynnistynyt", "Varu verkossa tarvitsee internetyhteyden. Tarkista yhteys ja yritä uudelleen.", "Yritä uudelleen", "Asenna Varu, niin voit käyttää sitä ilman internetiä"],
};
function failed(request, err) {
  const reason = String(err?.message ?? err);
  if (request.mode !== "navigate") return new Response(`Varu could not start: ${reason}`, { status: 503 });
  const lang = (self.navigator.languages ?? []).map((l) => l.slice(0, 2)).find((l) => FAILED[l]) ?? "en";
  const [title, text, again, install] = FAILED[lang];
  const esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  return new Response(`<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Varu</title><style>:root{color-scheme:light dark;font:16px/1.5 system-ui,sans-serif}body{max-width:32rem;margin:15vh auto;padding:0 16px}
button{font:inherit;padding:8px 16px;margin:8px 0 24px}small{opacity:.6}</style>
<h1>${esc(title)}</h1><p>${esc(text)}</p><button onclick="location.reload()">${esc(again)}</button>
<p><a href="${SITE}">${esc(install)}</a></p><p><small>${esc(reason)}</small></p>
<script>addEventListener("online", () => location.reload())</script>`, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

// ---------- the drive ----------

// The launcher running, and for which region (live/; null for the saved one).
// Each start has two stages: the drive's files (quick: a list, or the saved
// files), which answer most requests by themselves (local below), and the
// launcher (slow: fetched and compiled), started at once in the background.
let started = null; // { files, engine }
let running = null;
// Launchers start one after another: each takes over globalThis.fs and varuServe.
let starting = Promise.resolve();

// How far the launcher is, told to the pages (update.js shows it) as
// { type: "varu-engine", loaded, total, done, failed }; total 0 is not known.
let engineState = { loaded: 0, total: 0, done: false, failed: false };
let lastTold = 0;
async function tell(patch, always) {
  Object.assign(engineState, patch);
  const now = Date.now();
  if (!always && now - lastTold < 150) return;
  lastTold = now;
  for (const page of await self.clients.matchAll({ type: "window" })) page.postMessage({ type: "varu-engine", ...engineState });
}

// "reload": the install page changed the saved files, read them again on
// the next request. To a version waiting, "takeOverNow" (from a page about
// to reload, or the install page) and "takeOver" (from a page gone to the
// background: only if every Varu page is). "varu-engine?": how far the
// launcher is.
self.addEventListener("message", (event) => {
  if (event.data === "reload") started = null;
  if (event.data === "varu-engine?") event.source?.postMessage({ type: "varu-engine", ...engineState });
  if (event.data === "takeOverNow") self.skipWaiting();
  if (event.data === "takeOver") {
    event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((pages) => {
      if (pages.every((page) => page.visibilityState === "hidden" || !new URL(page.url).pathname.startsWith(SITE))) return self.skipWaiting();
    }));
  }
});

async function app(request, url, region) {
  const APP = region ? `${scope}${region}/` : `${scope}app/`;
  if (!started || running !== region) {
    running = region;
    started = begin(region);
  }
  const run = started;
  const nothing = (err) => {
    if (started === run) started = null;
    if (LIVE) return failed(request, err);
    return Response.redirect(`${scope}install/`, 302); // nothing installed (yet): the install page
  };
  let files;
  try {
    files = await run.files;
  } catch (err) {
    return nothing(err);
  }
  const path = `/${url.pathname.slice(APP.length)}${url.search}`;
  let res;
  try {
    res = await local(files, request, path);
  } catch (err) {
    return new Response(`Varu could not read ${path}: ${err?.message ?? err}`, { status: 500 });
  }
  if (!res) {
    let go;
    try {
      go = await run.engine;
    } catch (err) {
      return nothing(err);
    }
    try {
      res = await go(request.method, path, request.headers.get("Range") ?? "");
    } catch (err) {
      return new Response(`Varu could not read ${path}: ${err?.message ?? err}`, { status: 500 });
    }
  }
  const type = res.headers["Content-Type"] ?? "";
  let body = [101, 204, 205, 304].includes(res.status) ? null : res.body;
  const headers = new Headers(res.headers);
  if (body && type.startsWith("text/html")) {
    // The pages are written for a drive's root; here they live under app/ (or live/<region>/).
    body = new TextDecoder().decode(body).replace('<base href="/">', LIVE
      ? `<base href="${APP}"><script>document.documentElement.dataset.live = ""; try { sessionStorage.removeItem("varu.liveStart") } catch {}</script><script src="${SITE}update.js" data-scope="${SITE}" data-live="${region}" defer></script>`
      : `<base href="${APP}"><link rel="manifest" href="${scope}manifest.webmanifest">` +
        `<link rel="apple-touch-icon" href="${scope}apple-touch-icon.png"><meta name="apple-mobile-web-app-capable" content="yes">` +
        `<script src="${scope}update.js" data-scope="${scope}" defer></script>`);
    // The launcher's bar on a book's pages names the drive's root; here that is APP.
    body = body.replace('<script type="module" src="/js/library-bar.js">', `<script type="module" src="${APP}js/library-bar.js">`);
    headers.delete("Content-Length"); // the page is longer now
  }
  const to = headers.get("Location");
  if (to) headers.set("Location", to.startsWith("/") ? `${APP}${to.slice(1)}` : new URL(to, url).href);
  return new Response(body, { status: res.status, headers });
}

// Loads the drive's file list and, behind it, starts the launcher. Fails
// when nothing is installed. A launcher started before is left to the
// garbage collector.
function begin(region) {
  const files = (region ? siteFiles(region) : savedFiles()).then((files) => {
    if (!files.has("/drive/manifest.json") || !files.has("/drive/varu.wasm")) throw new Error("not installed");
    return files;
  });
  const engine = starting = starting.catch(() => {}).then(() => files).then((files) => boot(files, region));
  files.catch(() => {});
  engine.catch(() => {});
  return { files, engine };
}

async function boot(files, region) {
  engineState = { loaded: 0, total: 0, done: false, failed: false };
  try {
    const go = new Go();
    const { instance } = await instantiate(files, region && engineInfo, go.importObject);
    driveFS(files);
    delete globalThis.varuServe;
    go.run(instance);
    while (typeof globalThis.varuServe !== "function") await new Promise((r) => setTimeout(r, 0));
    await tell({ done: true }, true);
    return globalThis.varuServe;
  } catch (err) {
    await tell({ failed: true }, true);
    throw err;
  }
}

// The launcher as a WebAssembly instance. Online it is the site's one
// gzipped copy, kept in the cache by its hash (so a visit after the first
// downloads nothing); installed, the saved varu.wasm.
async function instantiate(files, engine, imports) {
  if (!engine || typeof DecompressionStream !== "function") {
    return WebAssembly.instantiate(await files.get("/drive/varu.wasm").arrayBuffer(), imports);
  }
  const blob = await engineBlob(engine);
  const wasm = () => new Response(blob.stream().pipeThrough(new DecompressionStream("gzip")), { headers: { "Content-Type": "application/wasm" } });
  try {
    return await WebAssembly.instantiateStreaming(wasm(), imports);
  } catch {
    return WebAssembly.instantiate(await wasm().arrayBuffer(), imports);
  }
}

async function engineBlob(engine) {
  const url = `${SITE}${engine.file}?v=${engine.hash}`;
  const cache = await caches.open(ENGINE);
  const kept = await cache.match(url);
  if (kept) return kept.blob();
  const res = await retry(url, {}, engine.file);
  await tell({ loaded: 0, total: engine.size }, true);
  const chunks = [];
  let loaded = 0;
  if (res.body) {
    const reader = res.body.getReader();
    for (let r; !(r = await reader.read()).done;) {
      chunks.push(r.value);
      loaded += r.value.byteLength;
      tell({ loaded });
    }
  } else {
    chunks.push(await res.arrayBuffer());
  }
  const blob = new Blob(chunks, { type: "application/gzip" });
  try {
    await cache.put(url, new Response(blob));
    // An older launcher is no use any more.
    const now = new URL(url, location.href).href;
    for (const key of await cache.keys()) if (key.url !== now) await cache.delete(key);
  } catch { /* storage full: it is fetched again next time */ }
  return blob;
}

// ---------- answering without the launcher ----------

// What launcher/server.go answers from the drive's files alone: the
// manifest, the status, the library when there is none, and the files
// themselves (with Range, which the map reads its tiles by). Null for
// the rest (a missing file, routes, places, a book's pages): the launcher
// answers those.
const TYPES = {
  html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8", json: "application/json", geojson: "application/geo+json", svg: "image/svg+xml",
  pbf: "application/x-protobuf", pmtiles: "application/octet-stream", pdf: "application/pdf",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", ico: "image/x-icon",
  woff: "font/woff", woff2: "font/woff2", txt: "text/plain; charset=utf-8", wasm: "application/wasm",
  webmanifest: "application/manifest+json",
};
const DATA_DIRS = ["maps", "pois", "docs"];

async function local(files, request, path) {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const [raw] = path.split("?");
  let name;
  try {
    name = decodeURIComponent(raw);
  } catch {
    return null;
  }
  const common = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cache-Control": "no-cache" };
  const json = (value) => {
    const body = new TextEncoder().encode(JSON.stringify(value));
    return { status: 200, headers: { "Content-Type": "application/json", ...common }, body: request.method === "HEAD" ? null : body };
  };
  const text = async (file) => new TextDecoder().decode(await file.arrayBuffer());
  if (name === "/manifest.json") {
    const file = files.get("/drive/manifest.json");
    let manifest;
    try {
      manifest = JSON.parse(await text(file));
    } catch {
      return null;
    }
    return json(present(files, manifest));
  }
  if (name === "/api/status") {
    const version = files.has("/drive/version") ? (await text(files.get("/drive/version"))).trim() : "";
    return json({ version: version || "dev", library: hasBooks(files), lan: false, addresses: [], remote: false });
  }
  if (name === "/api/library") return hasBooks(files) ? null : json([]);
  if (name.startsWith("/api/") || (name.startsWith("/library/") && name !== "/library/")) return null;

  let key;
  if (name === "/library/") key = "/drive/app/library.html";
  else {
    if (name.endsWith("/index.html")) return null; // the launcher redirects it to its folder
    const top = name.split("/")[1];
    key = `/drive${DATA_DIRS.includes(top) && name.startsWith(`/${top}/`) ? "" : "/app"}${name.endsWith("/") ? `${name}index.html` : name}`;
  }
  if (key.split("/").some((part) => part.startsWith(".") || part === "..")) return null;
  const file = files.get(key);
  if (!file) {
    // A folder asked for without its closing slash.
    if (!name.endsWith("/") && files.has(`${key}/index.html`)) {
      return { status: 301, headers: { Location: `${raw}/${path.slice(raw.length)}`, ...common }, body: null };
    }
    return null;
  }

  const size = file.size;
  const headers = { "Content-Type": TYPES[key.slice(key.lastIndexOf(".") + 1).toLowerCase()] ?? "application/octet-stream", "Accept-Ranges": "bytes", ...common };
  let status = 200;
  let from = 0;
  let to = size; // exclusive
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("Range") ?? "");
  if (range && (range[1] || range[2])) {
    const [a, b] = [range[1], range[2]];
    if (!a) from = Math.max(0, size - Number(b)); // the last n bytes
    else {
      from = Number(a);
      to = b ? Math.min(size, Number(b) + 1) : size;
    }
    if (from >= size || to <= from || (!a && Number(b) === 0)) {
      return { status: 416, headers: { ...headers, "Content-Range": `bytes */${size}`, "Content-Length": "0" }, body: null };
    }
    status = 206;
    headers["Content-Range"] = `bytes ${from}-${to - 1}/${size}`;
  }
  headers["Content-Length"] = String(to - from);
  return { status, headers, body: request.method === "HEAD" ? null : await file.slice(from, to).arrayBuffer() };
}

// Whether the drive has a library, as hasBooks in launcher/library.go.
const hasBooks = (files) => [...files.keys()].some((k) => /^\/drive\/library\/[^/]+\.zim$/.test(k));

// The manifest without the parts whose files are missing, as present in
// launcher/server.go: the pages offer only what is there.
function present(files, manifest) {
  const has = (part) => {
    const file = part?.file;
    if (typeof file !== "string" || file === "") return true; // nothing to check
    return !file.startsWith("/") && !file.split("/").includes("..") && files.has(`/drive/${file}`);
  };
  for (const key of ["map", "routing", "places"]) if (key in manifest && !has(manifest[key])) delete manifest[key];
  if (Array.isArray(manifest.pois)) manifest.pois = manifest.pois.filter(has);
  return manifest;
}

async function savedFiles() {
  const root = await navigator.storage.getDirectory();
  const dir = await root.getDirectoryHandle("drive");
  // The version in use (download.js): path -> hash, saved as "path~hash".
  // An install from before that ("done") still has files named by path.
  // Several countries list theirs as "<region>/path", saved by path.
  const state = JSON.parse(await (await (await dir.getFileHandle(".state")).getFile()).text());
  const named = state.files ? (path, hash) => `${encodeURIComponent(path)}~${hash}` : (path) => encodeURIComponent(path);
  const many = state.regions?.length > 1;
  const files = new Map();
  for (const [path, hash] of Object.entries(state.files ?? (state.partial ? {} : state.done))) {
    files.set(`/drive/${path}`, await (await dir.getFileHandle(named(many ? path.slice(path.indexOf("/") + 1) : path, hash))).getFile());
  }
  return many ? oneDrive(files, state.regions) : files;
}

// Several countries' files (/drive/<region>/…), home first, as one drive
// like the desktop installer makes (installer/install.go): the home
// country's app, varu.wasm and version, each country's maps under maps/
// and guide as app/guides/<region>.json, each place layer with the
// features of all of them, and a manifest that lists them all. Only the
// manifest and the layers are made here; the rest is read where it is.
async function oneDrive(saved, regions) {
  const files = new Map();
  const layers = new Map(); // pois/<layer>.geojson -> each country's file
  for (const [key, file] of saved) {
    const [region, ...rest] = key.slice("/drive/".length).split("/");
    const path = rest.join("/");
    if (path === "app/guides.json") files.set(`/drive/app/guides/${region}.json`, file);
    if (path.startsWith("pois/")) layers.set(path, [...(layers.get(path) ?? []), file]);
    else if (path !== "manifest.json" && (region === regions[0] || !path.startsWith("app/")) && !files.has(`/drive/${path}`)) {
      files.set(`/drive/${path}`, file);
    }
  }
  const readJSON = async (file) => JSON.parse(await file.text());
  // An object on a border is in both countries' layers, with the same id: once is enough.
  const counts = new Map(); // layer id -> features
  for (const [path, parts] of layers) {
    const [first, ...more] = await Promise.all(parts.map(readJSON));
    const id = (f) => (f.id === undefined ? "" : JSON.stringify(f.id));
    const features = [...(first.features ?? [])];
    const seen = new Set(features.map(id));
    for (const f of more.flatMap((layer) => layer.features ?? [])) {
      if (id(f) === "" || !seen.has(id(f))) features.push(f);
      seen.add(id(f));
    }
    counts.set(path.slice("pois/".length, -".geojson".length), features.length);
    files.set(`/drive/${path}`, more.length ? new Blob([JSON.stringify({ type: first.type, features })]) : parts[0]);
  }
  const manifests = await Promise.all(regions.map((region) => readJSON(saved.get(`/drive/${region}/manifest.json`))));
  const manifest = joinManifests(manifests, (path) => files.has(`/drive/${path}`), counts);
  files.set("/drive/manifest.json", new Blob([JSON.stringify(manifest, null, 2)]));
  return files;
}

// The home country's manifest (the first), extended as the installer's
// writeManifest and manyCountries do: the countries, their languages, a
// name for them all, one map over them (here a file each, map.files), a
// road network and places file each, every place layer with its labels in
// every language and its features counted, and the library of them all.
function joinManifests(manifests, has, counts) {
  const manifest = structuredClone(manifests[0]);
  const nameOf = (m) => (typeof m.name === "string" ? { en: m.name } : m.name ?? {});
  const short = (m, lang) => {
    const name = nameOf(m)[lang] || nameOf(m).en || "";
    const at = name.indexOf("– ");
    return at < 0 ? name : name.slice(at + 2);
  };
  const languages = [...new Set(manifests.flatMap((m) => m.languages ?? []).filter((l) => l !== "en")), "en"];
  manifest.languages = languages;
  manifest.name = Object.fromEntries(languages.map((lang) => [lang, `Varu – ${manifests.map((m) => short(m, lang)).join(", ")}`]));

  let [west, south, east, north] = [180, 90, -180, -90];
  manifest.regions = manifests.map((m) => {
    const bounds = m.map?.bounds;
    if (bounds?.length === 4) [west, south, east, north] = [Math.min(west, bounds[0]), Math.min(south, bounds[1]), Math.max(east, bounds[2]), Math.max(north, bounds[3])];
    const entry = { id: m.region, name: nameOf(m), country_code: m.country_code, bounds };
    if (has(`app/guides/${m.region}.json`)) entry.guides = `guides/${m.region}.json`;
    return entry;
  });

  // The map: each country's file, the home country's first and in "file".
  // It opens over home, as on its own.
  const maps = manifests.map((m) => m.map?.file).filter((file) => file && has(file));
  if (maps.length) {
    manifest.map = { ...(manifest.map ?? manifests.find((m) => m.map?.file === maps[0]).map) };
    if (!maps.includes(manifest.map.file)) manifest.map.file = maps[0];
    manifest.map.files = maps;
    if (west < east) manifest.map.bounds = [west, south, east, north];
  }

  for (const key of ["routing", "places"]) {
    const files = manifests.map((m) => m[key]?.file).filter((file) => file && has(file));
    if (!files.length) continue;
    const part = { ...(manifest[key] ?? {}) };
    if (!files.includes(part.file)) part.file = files[0]; // the home country's is missing: older readers get another
    part.files = files;
    manifest[key] = part;
  }

  const pois = manifest.pois ?? [];
  const byID = new Map(pois.map((layer) => [String(layer.id), layer]));
  for (const p of manifests.flatMap((m) => m.pois ?? [])) {
    let layer = byID.get(p.id);
    if (!layer) {
      layer = { id: p.id, file: `pois/${p.id}.geojson`, label: {}, color: p.color, default: p.default };
      byID.set(p.id, layer);
      pois.push(layer);
    }
    layer.label ??= {};
    for (const [lang, text] of Object.entries(p.label ?? {})) layer.label[lang] ??= text;
  }
  manifest.pois = pois.filter((layer) => counts.has(layer.id)).map((layer) => ({ ...layer, count: counts.get(layer.id) }));
  manifest.pois_offered = [...new Set(manifests.flatMap((m) => (m.pois ?? []).map((p) => p.id)))];

  const books = new Map();
  for (const book of manifests.flatMap((m) => m.library ?? [])) if (has(book.file) && !books.has(book.name)) books.set(book.name, book);
  manifest.library = [...books.values()];
  return manifest;
}

// The site's data/ as files that fetch what is read. A small file comes
// whole (and from the browser's cache next time); a large one (the map,
// roads, places) in 256 KB blocks, the last 128 of them kept.
async function siteFiles(region) {
  const base = `${SITE}data/${region}/`;
  const root = new URL(SITE, location.href);
  const list = await (await retry(`${base}files.json`, { cache: "no-cache" }, "files.json")).json();
  const BLOCK = 256 * 1024;
  const SMALL = 4 * 1024 * 1024;
  const blocks = new Map(); // "path@n" -> Promise<ArrayBuffer>, oldest first
  const files = new Map();
  for (const file of list.files) {
    const path = file.path.split("/").map(encodeURIComponent).join("/");
    const url = `${base}${path}`;
    // Part i: in the region's folder, or on a data site beside the main one (web/build.sh).
    const partURL = (i) => ((file.at?.[i] ?? 0) === 0 ? `${url}.${i}` : new URL(`${list.sites[file.at[i]]}${region}/${path}.${i}`, root).href);
    const get = async (url, init) => (await retry(url, init, file.path)).arrayBuffer();
    let whole = null;
    const block = (n) => {
      const key = `${file.path}@${n}`;
      let p = blocks.get(key);
      if (p) blocks.delete(key);
      else {
        // Parts are whole numbers of blocks, so a block is never in two.
        const at = n * BLOCK;
        const part = file.parts ? Math.floor(at / list.partSize) : 0;
        const from = at - part * list.partSize;
        p = get(file.parts ? partURL(part) : url, { headers: { Range: `bytes=${from}-${from + BLOCK - 1}` } });
        p.catch(() => blocks.delete(key));
      }
      blocks.set(key, p);
      if (blocks.size > 128) blocks.delete(blocks.keys().next().value);
      return p;
    };
    const read = async (from, to) => {
      to = Math.min(to, file.size);
      if (from >= to) return new ArrayBuffer(0);
      if (file.size <= SMALL) return (await (whole ??= get(file.hash ? `${url}?v=${file.hash}` : url).catch((e) => { whole = null; throw e; }))).slice(from, to);
      const out = new Uint8Array(to - from);
      const first = Math.floor(from / BLOCK);
      const got = await Promise.all(Array.from({ length: Math.floor((to - 1) / BLOCK) - first + 1 }, (_, i) => block(first + i)));
      got.forEach((data, i) => {
        const at = (first + i) * BLOCK;
        const piece = new Uint8Array(data, Math.max(0, from - at), Math.min(data.byteLength, to - at) - Math.max(0, from - at));
        out.set(piece, Math.max(0, at - from));
      });
      return out.buffer;
    };
    files.set(`/drive/${file.path}`, {
      size: file.size,
      lastModified: 0,
      slice: (from, to) => ({ arrayBuffer: () => read(from, to) }),
      arrayBuffer: () => read(0, file.size),
    });
  }
  return files;
}

// The little of Node's fs that Go's os package uses, read-only, over the
// saved files. Reads slice the file, so a large map is never loaded whole.
// Open files are numbered across launchers, so one that is being replaced
// still reads its own files, never another's under the same number.
const open = new Map(); // fd -> { path, pos, file, stat }
let nextFD = 10;
function driveFS(files) {
  const dirs = new Map(); // folder -> names in it
  for (const path of files.keys()) {
    for (let p = path; p !== "/";) {
      const parent = p.slice(0, p.lastIndexOf("/")) || "/";
      if (!dirs.has(parent)) dirs.set(parent, new Set());
      dirs.get(parent).add(p.slice(parent.length + (parent === "/" ? 0 : 1)));
      p = parent;
    }
  }
  const fail = (code) => Object.assign(new Error(code), { code });
  const stat = (path) => {
    path = path.replace(/\/+$/, "") || "/";
    const file = files.get(path);
    if (!file && !dirs.has(path)) return null;
    const dir = !file;
    const ms = file?.lastModified ?? 0;
    return {
      dev: 0, ino: 0, mode: dir ? 0o40555 : 0o100444, nlink: 1, uid: 0, gid: 0, rdev: 0,
      size: file?.size ?? 0, blksize: 4096, blocks: Math.ceil((file?.size ?? 0) / 512),
      atimeMs: ms, mtimeMs: ms, ctimeMs: ms, isDirectory: () => dir,
    };
  };
  Object.assign(globalThis.fs, {
    constants: { O_WRONLY: 1, O_RDWR: 2, O_CREAT: 64, O_EXCL: 128, O_TRUNC: 512, O_APPEND: 1024, O_DIRECTORY: 65536 },
    open(path, flags, mode, cb) {
      if (flags & 3) return cb(fail("EACCES"));
      if (!stat(path)) return cb(fail("ENOENT"));
      path = path.replace(/\/+$/, "") || "/";
      open.set(nextFD, { path, pos: 0, file: files.get(path), stat: stat(path) });
      cb(null, nextFD++);
    },
    close(fd, cb) { open.delete(fd); cb(null); },
    stat(path, cb) { const st = stat(path); st ? cb(null, st) : cb(fail("ENOENT")); },
    lstat(path, cb) { this.stat(path, cb); },
    fstat(fd, cb) { const f = open.get(fd); f ? cb(null, f.stat) : cb(fail("EBADF")); },
    readdir(path, cb) { const names = dirs.get(path.replace(/\/+$/, "") || "/"); names ? cb(null, [...names]) : cb(fail("ENOTDIR")); },
    read(fd, buffer, offset, length, position, cb) {
      const f = open.get(fd);
      const file = f?.file;
      if (!file) return cb(fail("EBADF"));
      const at = position ?? f.pos;
      file.slice(at, at + length).arrayBuffer().then((data) => {
        buffer.set(new Uint8Array(data), offset);
        if (position === null || position === undefined) f.pos += data.byteLength;
        cb(null, data.byteLength);
      }, () => cb(fail("EIO")));
    },
  });
}
