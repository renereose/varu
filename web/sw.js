// The web app's service worker. Under app/ it answers every request with
// the launcher itself (varu.wasm, launcher/wasm.go), reading the drive the
// install page saved in the browser's private storage (OPFS, folder
// "drive"). Everything else here is the install page, kept for offline.
//
// Registered for live/ instead (live/index.html), it is the online Varu:
// the same launcher reading the site's own data/ over the network, a piece
// at a time, with nothing saved. live/<region>/ is that country; anything
// else under live/ goes to the first country's. One country runs at a time.

importScripts("wasm_exec.js");

const SHELL = "varu-shell-v2";
const SHELL_FILES = ["./", "install.js", "download.js", "update.js", "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-maskable.png", "apple-touch-icon.png"];
const scope = new URL(self.registration.scope).pathname; // "/varu/", or "/varu/live/"
const LIVE = scope.endsWith("/live/");
const SITE = LIVE ? scope.slice(0, -"live/".length) : scope;

self.addEventListener("install", (event) => {
  if (LIVE) return self.skipWaiting();
  event.waitUntil(caches.open(SHELL).then((cache) => cache.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  if (LIVE) return event.waitUntil(self.clients.claim());
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== SHELL).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== location.origin || !url.pathname.startsWith(scope)) return;
  if (LIVE) event.respondWith(live(event.request, url));
  else if (url.pathname.startsWith(`${scope}app/`)) event.respondWith(app(event.request, url, null));
  else if (event.request.method === "GET" && !url.pathname.startsWith(`${scope}data/`)) event.respondWith(shell(event.request));
});

// The install page: the network when there is one, else the saved copy.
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
async function live(request, url) {
  let ids;
  try {
    ids = await (regions ??= fetch(`${SITE}data/regions.json`, { cache: "no-cache" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`${res.status} for regions.json`))))
      .then((list) => list.regions.map((r) => r.id)));
  } catch (err) {
    regions = null;
    return new Response(`Varu could not start: ${err?.message ?? err}`, { status: 503 });
  }
  const rest = url.pathname.slice(scope.length);
  const first = rest.split("/")[0];
  // live/, and links from before there were countries: the first one.
  if (!ids.includes(first)) return Response.redirect(new URL(`${scope}${ids[0]}/${rest}${url.search}`, location.href).href, 302);
  if (rest === first) return Response.redirect(new URL(`${scope}${first}/${url.search}`, location.href).href, 302);
  return app(request, url, first);
}

// ---------- the drive ----------

// The launcher running, and for which region (live/; null for the saved one).
let started = null;
let running = null;
// They start one after another: each takes over globalThis.fs and varuServe.
let starting = Promise.resolve();

// The install page changed the saved files: read them again on the next request.
self.addEventListener("message", (event) => {
  if (event.data === "reload") started = null;
});

async function app(request, url, region) {
  const APP = region ? `${scope}${region}/` : `${scope}app/`;
  if (!started || running !== region) {
    running = region;
    started = starting = starting.catch(() => {}).then(() => start(region));
  }
  const starts = started;
  let go;
  try {
    go = await starts;
  } catch (err) {
    if (started === starts) started = null;
    if (LIVE) return new Response(`Varu could not start: ${err?.message ?? err}`, { status: 503 });
    return Response.redirect(scope, 302); // nothing installed (yet): the install page
  }
  const path = `/${url.pathname.slice(APP.length)}${url.search}`;
  let res;
  try {
    res = await go(request.method, path, request.headers.get("Range") ?? "");
  } catch (err) {
    return new Response(`Varu could not read ${path}: ${err?.message ?? err}`, { status: 500 });
  }
  const type = res.headers["Content-Type"] ?? "";
  let body = [101, 204, 205, 304].includes(res.status) ? null : res.body;
  if (body && type.startsWith("text/html")) {
    // The pages are written for a drive's root; here they live under app/ (or live/<region>/).
    body = new TextDecoder().decode(body).replace('<base href="/">', LIVE
      ? `<base href="${APP}"><script>document.documentElement.dataset.live = ""</script><script src="${SITE}update.js" data-scope="${SITE}" data-live="${region}" defer></script>`
      : `<base href="${APP}"><link rel="manifest" href="${scope}manifest.webmanifest">` +
        `<link rel="apple-touch-icon" href="${scope}apple-touch-icon.png"><meta name="apple-mobile-web-app-capable" content="yes">` +
        `<script src="${scope}update.js" data-scope="${scope}" defer></script>`);
  }
  const headers = new Headers(res.headers);
  const to = headers.get("Location");
  if (to) headers.set("Location", to.startsWith("/") ? `${APP}${to.slice(1)}` : new URL(to, url).href);
  return new Response(body, { status: res.status, headers });
}

// Loads the drive's file list and starts the launcher. Fails when nothing
// is installed. A launcher started before is left to the garbage collector.
async function start(region) {
  const files = region ? await siteFiles(region) : await savedFiles();
  if (!files.has("/drive/manifest.json") || !files.has("/drive/varu.wasm")) throw new Error("not installed");
  driveFS(files);
  const go = new Go();
  const { instance } = await WebAssembly.instantiate(await files.get("/drive/varu.wasm").arrayBuffer(), go.importObject);
  delete globalThis.varuServe;
  go.run(instance);
  while (typeof globalThis.varuServe !== "function") await new Promise((r) => setTimeout(r, 0));
  return globalThis.varuServe;
}

async function savedFiles() {
  const root = await navigator.storage.getDirectory();
  const dir = await root.getDirectoryHandle("drive");
  // The version in use (download.js): path -> hash, saved as "path~hash".
  // An install from before that ("done") still has files named by path.
  const state = JSON.parse(await (await (await dir.getFileHandle(".state")).getFile()).text());
  const named = state.files ? (path, hash) => `${encodeURIComponent(path)}~${hash}` : (path) => encodeURIComponent(path);
  const files = new Map();
  for (const [path, hash] of Object.entries(state.files ?? (state.partial ? {} : state.done))) {
    files.set(`/drive/${path}`, await (await dir.getFileHandle(named(path, hash))).getFile());
  }
  return files;
}

// The site's data/ as files that fetch what is read. A small file comes
// whole (and from the browser's cache next time); a large one (the map,
// roads, places) in 256 KB blocks, the last 128 of them kept.
async function siteFiles(region) {
  const base = `${SITE}data/${region}/`;
  const root = new URL(SITE, location.href);
  const res = await fetch(`${base}files.json`, { cache: "no-cache" });
  if (!res.ok) throw new Error(`${res.status} for files.json`);
  const list = await res.json();
  const BLOCK = 256 * 1024;
  const SMALL = 4 * 1024 * 1024;
  const blocks = new Map(); // "path@n" -> Promise<ArrayBuffer>, oldest first
  const files = new Map();
  for (const file of list.files) {
    const path = file.path.split("/").map(encodeURIComponent).join("/");
    const url = `${base}${path}`;
    // Part i: in the region's folder, or on a data site beside the main one (web/build.sh).
    const partURL = (i) => ((file.at?.[i] ?? 0) === 0 ? `${url}.${i}` : new URL(`${list.sites[file.at[i]]}${region}/${path}.${i}`, root).href);
    // GitHub Pages now and then answers 503 when asked quickly: try again.
    const get = async (url, init) => {
      for (let tries = 1; ; tries++) {
        const res = await fetch(url, init).catch((err) => { if (tries === 4) throw err; });
        if (res?.ok) return res.arrayBuffer();
        await res?.body?.cancel(); // else it holds the connection
        if (res && (tries === 4 || (res.status < 500 && res.status !== 429))) throw new Error(`${res.status} for ${file.path}`);
        await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** tries));
      }
    };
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
      if (file.size <= SMALL) return (await (whole ??= get(url).catch((e) => { whole = null; throw e; }))).slice(from, to);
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
