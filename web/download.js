// Keeps a region in the browser's private storage (OPFS, folder "drive"),
// or several countries. The only code that knows how it is laid out; the
// pages and sw.js ask it.
//
// Each file is saved under its path and hash ("app%2Findex.html~1a2b…"), so
// a new version is written beside the old one and nothing in use changes
// under the app's feet. ".state" names the files of the version in use and
// the parts left out, and is replaced in one write when a new version is
// complete: that is the switch-over. ".next" records an install or update
// under way, so an interrupted one carries on where it was. Files no
// version names are removed at the next "status".
//
// Several countries: ".state" also has "regions" (their ids, home first)
// and lists each country's files under "<region>/" ("lv/maps/lv.pmtiles"),
// saved under their own path all the same, so a country added or taken
// away leaves the others' files where they are. The app, varu.wasm and
// version come only with the home country: they are the same in all.
// sw.js puts them together into one drive.
//
// Messages in:
//   { check }          can this browser do it? -> { supported }
//   { status, list }   -> { installed, region (home), regions, built, without, update (bytes to fetch),
//                         pending, migrated (files were renamed: sw.js must read them again) }
//   { status, lists }  the same, with each installed country's list, home first
//   { base, list, without }  install or update from base (the region's folder
//                      URL), leaving out the parts in without (as before if not given)
//                      -> { done, total, path } while going, then { finished } or { error }
//   { regions: [{ base, list }, …], without }  the same for one or more countries, home first
// list is the region's files.json. Installing other countries replaces the
// ones saved: their files are simply no longer named once the new ones are in.

const name = (path, hash) => `${encodeURIComponent(path)}~${hash}`;
// The saved names of a version's files (path -> hash), with several
// countries listed under "<region>/".
const names = (files, regions) => Object.entries(files ?? {})
  .map(([key, hash]) => name(regions?.length > 1 ? key.slice(key.indexOf("/") + 1) : key, hash));
// The parts a person may leave out (install.js offers them).
const PARTS = {
  map: (path) => path.endsWith(".pmtiles") || path.startsWith("pois/"),
  places: (path) => path.endsWith(".places"),
  roads: (path) => path.endsWith(".graph"),
  books: (path) => path.startsWith("library/"),
};
// The order they download in, as install.js shows them: the app, the map
// layers, handbooks, places, roads, then the map.
const ORDER = [(path) => path.startsWith("pois/"), PARTS.books, PARTS.places, PARTS.roads, (path) => path.endsWith(".pmtiles")];
const rank = (path) => ORDER.findIndex((has) => has(path)) + 1;
// What only the home country brings.
const shared = (path) => path !== "app/guides.json" && (path.startsWith("app/") || path === "varu.wasm" || path === "version");
// The files to save, each with key (the path .state lists it under), name
// (the saved one), and its country's list and base.
const wanted = (regions, without) => regions.flatMap(({ list, base }, i) => (list?.files ?? [])
  .filter((f) => !without.some((part) => PARTS[part]?.(f.path)) && (i === 0 || !shared(f.path)))
  .map((f) => ({ ...f, key: regions.length > 1 ? `${list.region}/${f.path}` : f.path, name: name(f.path, f.hash), list, base })));
// Small files are fetched this many at a time: an app has hundreds, and
// each costs a round trip.
const AT_ONCE = 8;
let migrated = false;

onmessage = async ({ data }) => {
  if (data.check) {
    postMessage({ supported: typeof FileSystemFileHandle !== "undefined" && "createSyncAccessHandle" in FileSystemFileHandle.prototype });
    return;
  }
  try {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("drive", { create: true });
    if (data.status) postMessage(await status(dir, data.lists ?? (data.list ? [data.list] : [])));
    else await download(dir, data.regions ?? [{ base: data.base, list: data.list }], data.without);
  } catch (err) {
    postMessage({ error: String(err?.message ?? err) });
  }
};

async function status(dir, lists) {
  const state = await readState(dir);
  const next = await readJSON(dir, ".next");
  // Clear out what no version names any more (the last update's leftovers).
  const keep = new Set([".state", ".next", ...names(state.files, state.regions),
    ...names(next?.files, next?.regions), ...names(next?.partials, next?.regions)]);
  for await (const entry of dir.keys()) if (!keep.has(entry)) await dir.removeEntry(entry).catch(() => {});
  const without = state.without ?? [];
  const saved = new Set(names(state.files, state.regions));
  const update = wanted(lists.map((list) => ({ list })), without).filter((f) => !saved.has(f.name)).reduce((n, f) => n + f.size, 0);
  const home = state.regions?.length > 1 ? `${state.regions[0]}/manifest.json` : "manifest.json";
  const manifest = state.files[home] ? await readJSON(dir, name("manifest.json", state.files[home])) : null;
  const region = manifest?.region ?? null;
  return { installed: !!state.files[home], region, regions: state.regions ?? (region ? [region] : []), built: state.built ?? null,
    without, update, pending: !!next, migrated };
}

async function download(dir, regions, without) {
  const state = await readState(dir);
  without ??= state.without ?? [];
  const ids = regions.map((r) => r.list.region);
  const files = wanted(regions, without).sort((a, b) => rank(a.path) - rank(b.path));
  // Saved already: in the version in use, or by an install under way,
  // which may have been of other countries. Its files that are wanted
  // here carry over.
  const before = (await readJSON(dir, ".next")) ?? {};
  const saved = new Set([...names(state.files, state.regions), ...names(before.files, before.regions)]);
  const had = new Set(names(before.files, before.regions));
  const partly = new Set(names(before.partials, before.regions));
  const next = { ...(ids.length > 1 ? { regions: ids } : {}), files: {}, partials: {} }; // partials: large files part-way done
  for (const f of files) {
    if (had.has(f.name)) next.files[f.key] = f.hash;
    if (partly.has(f.name)) next.partials[f.key] = f.hash;
  }
  let saving = Promise.resolve();
  const save = () => (saving = saving.then(() => writeJSON(dir, ".next", next)));
  const last = (f) => f.path === "manifest.json";
  const order = [...files.filter((f) => !last(f)), ...files.filter(last)];
  const total = files.reduce((n, f) => n + f.size, 0);
  let done = 0;
  // Progress names the first file in order not yet finished.
  const finished = new Set();
  let first = 0;
  const tick = () => {
    while (first < order.length && finished.has(order[first].key)) first++;
    postMessage({ done, total, path: order[Math.min(first, order.length - 1)].path });
  };

  // A file two countries have alike (an empty layer, say) is saved once.
  const fetching = new Map(); // name -> its fetch
  const fetchFile = (file) => {
    const earlier = fetching.get(file.name);
    if (!earlier) {
      const fetched = fetchNew(file);
      fetching.set(file.name, fetched);
      return fetched;
    }
    return earlier.then(async () => {
      done += file.size;
      next.files[file.key] = file.hash;
      await save();
    });
  };

  async function fetchNew(file) {
    const { list, base } = file;
    const fileName = file.name;
    if (saved.has(fileName) && await sizeOf(dir, fileName) === file.size) {
      done += file.size;
      return;
    }
    const access = await (await dir.getFileHandle(fileName, { create: true })).createSyncAccessHandle();
    try {
      const parts = file.parts || 1;
      // A large file carries on at its first part not yet complete.
      const from = file.parts && next.partials[file.key] === file.hash
        ? Math.min(Math.floor(access.getSize() / list.partSize), parts - 1) : 0;
      access.truncate(from * list.partSize);
      done += from * list.partSize;
      if (file.parts) {
        next.partials[file.key] = file.hash;
        await save();
      }
      const part = async (i) => {
        const url = partURL(base, list, file, i);
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) {
          await res.body?.cancel(); // else it holds the connection
          throw Object.assign(new Error(`${res.status} for ${file.path}`), { final: res.status < 500 && res.status !== 429 });
        }
        let at = i * list.partSize;
        access.truncate(at);
        const reader = res.body.getReader();
        for (;;) {
          const { done: end, value } = await reader.read();
          if (end) break;
          access.write(value, { at });
          at += value.byteLength;
          done += value.byteLength;
          tick();
        }
      };
      // GitHub Pages now and then answers 503, or a connection drops: wait
      // and try again (2, 4, 8, 16 s) before giving up.
      for (let i = from; i < parts; i++) {
        for (let tries = 1; ; tries++) {
          const before = done;
          try {
            await part(i);
            break;
          } catch (err) {
            done = before;
            if (tries === 5 || err.final) throw err;
            await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** tries));
          }
        }
      }
      access.flush();
      if (access.getSize() !== file.size) throw new Error(`${file.path} came out the wrong size`);
    } finally {
      access.close();
    }
    next.files[file.key] = file.hash;
    delete next.partials[file.key];
    await save();
  }

  // Everything but the manifest, a few at a time in order; then the manifest.
  const queue = order.filter((f) => !last(f));
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let file; (file = queue.shift());) {
      await fetchFile(file);
      finished.add(file.key);
      tick();
    }
  }));
  for (const file of order.filter(last)) {
    await fetchFile(file);
    finished.add(file.key);
    tick();
  }
  await saving;

  // Every file is there: switch over in one write.
  const manifestFile = files.find(last); // the home country's
  const manifest = JSON.parse(await (await (await dir.getFileHandle(manifestFile.name)).getFile()).text());
  await writeJSON(dir, ".state", { files: Object.fromEntries(files.map((f) => [f.key, f.hash])), without, built: manifest.built ?? null,
    ...(ids.length > 1 ? { regions: ids } : {}) });
  await dir.removeEntry(".next").catch(() => {});
  postMessage({ finished: true });
}

// Where part i of a file is (or the file, if it is not split): in the
// region's folder, or on one of the data sites beside the main one
// (web/build.sh), whose addresses are relative to the main site's root.
function partURL(base, list, file, i) {
  const path = file.path.split("/").map(encodeURIComponent).join("/");
  if (!file.parts) return `${base}${path}`;
  const site = file.at?.[i] ?? 0;
  if (site === 0) return `${base}${path}.${i}`;
  return new URL(`${list.sites[site]}${list.region}/${path}.${i}`, new URL("../../", base)).href;
}

// The version in use. An install from before files carried their hash
// (".state" with "done") is renamed to the new names where the browser can.
async function readState(dir) {
  const state = (await readJSON(dir, ".state")) ?? {};
  if (state.files) return state;
  const files = {};
  if (!state.partial) {
    for (const [path, hash] of Object.entries(state.done ?? {})) {
      const handle = await dir.getFileHandle(encodeURIComponent(path)).catch(() => null);
      if (handle?.move && await handle.move(name(path, hash)).then(() => true, () => false)) files[path] = hash;
    }
  }
  const renamed = { files, built: null };
  if (files["manifest.json"]) {
    renamed.built = JSON.parse(await (await (await dir.getFileHandle(name("manifest.json", files["manifest.json"]))).getFile()).text()).built ?? null;
  }
  if (state.done) {
    await writeJSON(dir, ".state", renamed);
    migrated = true;
  }
  return renamed;
}

async function sizeOf(dir, fileName) {
  try {
    return (await (await dir.getFileHandle(fileName)).getFile()).size;
  } catch {
    return -1;
  }
}

async function readJSON(dir, fileName) {
  try {
    return JSON.parse(await (await (await dir.getFileHandle(fileName)).getFile()).text());
  } catch {
    return null;
  }
}

async function writeJSON(dir, fileName, value) {
  const access = await (await dir.getFileHandle(fileName, { create: true })).createSyncAccessHandle();
  try {
    const data = new TextEncoder().encode(JSON.stringify(value));
    access.truncate(0);
    access.write(data, { at: 0 });
    access.flush();
  } finally {
    access.close();
  }
}
