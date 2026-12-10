// In the web app's pages (sw.js adds it): when Varu opens with internet,
// check for a newer version and update in the background. A small update
// (new app code, a new road network) downloads by itself; a large one (a
// new map) asks first, as it may be on mobile data. download.js writes the
// new files beside the ones in use and switches over at the end, so Varu
// keeps working throughout; the next page opened is the new version.
(() => {
  "use strict";
  const scope = document.currentScript.dataset.scope;
  const region = document.currentScript.dataset.live;
  const AUTO = 50e6; // bytes fetched without asking
  const QUIET_MS = 10 * 60 * 1000; // between checks, unless one is under way
  const STRINGS = {
    en: {
      available: "A new version of Varu is ready ({size}).",
      update: "Update",
      later: "Later",
      updating: "Updating Varu… {done} of {total}{speed}",
      done: "Varu is updated.",
      reload: "Reload",
      failed: "The update stopped. It carries on the next time Varu opens with internet.",
      live: "This is Varu online. Install it to keep it working without the internet.",
      install: "Install",
      close: "Close",
      engine: "Getting Varu ready",
    },
    et: {
      available: "Varu uus versioon on valmis ({size}).",
      update: "Uuenda",
      later: "Hiljem",
      updating: "Uuendan Varut… {done} / {total}{speed}",
      done: "Varu on uuendatud.",
      reload: "Laadi uuesti",
      failed: "Uuendamine katkes. See jätkub, kui avad Varu järgmine kord internetiga.",
      live: "See on Varu veebis. Paigalda see, et see töötaks ka ilma internetita.",
      install: "Paigalda",
      close: "Sulge",
      engine: "Varu valmistub",
    },
    lv: {
      available: "Ir gatava jauna Varu versija ({size}).",
      update: "Atjaunināt",
      later: "Vēlāk",
      updating: "Atjauninām Varu… {done} no {total}{speed}",
      done: "Varu ir atjaunināts.",
      reload: "Ielādēt vēlreiz",
      failed: "Atjaunināšana apstājās. Tā turpināsies nākamreiz, kad Varu atvērsies ar internetu.",
      live: "Šī ir Varu tiešsaistē. Instalējiet to, lai tas darbotos arī bez interneta.",
      install: "Instalēt",
      close: "Aizvērt",
      engine: "Varu gatavojas",
    },
    lt: {
      available: "Paruošta nauja Varu versija ({size}).",
      update: "Atnaujinti",
      later: "Vėliau",
      updating: "Atnaujinama Varu… {done} iš {total}{speed}",
      done: "Varu atnaujinta.",
      reload: "Įkelti iš naujo",
      failed: "Atnaujinimas sustojo. Jis tęsis, kai kitą kartą atidarysite Varu su internetu.",
      live: "Tai Varu internete. Įdiekite, kad veiktų ir be interneto.",
      install: "Įdiegti",
      close: "Uždaryti",
      engine: "Varu ruošiasi",
    },
    fi: {
      available: "Varun uusi versio on valmis ({size}).",
      update: "Päivitä",
      later: "Myöhemmin",
      updating: "Päivitetään Varua… {done} / {total}{speed}",
      done: "Varu on päivitetty.",
      reload: "Lataa uudelleen",
      failed: "Päivitys keskeytyi. Se jatkuu, kun seuraavan kerran avaat Varun internetin kanssa.",
      live: "Tämä on Varu verkossa. Asenna se, niin se toimii myös ilman internetiä.",
      install: "Asenna",
      close: "Sulje",
      engine: "Varu valmistautuu",
    },
  };

  const lang = () => (STRINGS[document.documentElement.lang] ? document.documentElement.lang : "en");
  const t = (key, vars = {}) => STRINGS[lang()][key].replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
  const size = (bytes) => `${new Intl.NumberFormat(lang(), { maximumFractionDigits: bytes < 1e9 ? 0 : 1 })
    .format(bytes < 1e9 ? Math.max(1, bytes / 1e6) : bytes / 1e9)} ${bytes < 1e9 ? "MB" : "GB"}`;
  const stored = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
  const store = (key, value) => { try { localStorage.setItem(key, value); } catch { /* private mode */ } };

  // While the online Varu's launcher loads (sw.js tells how far it is): a
  // pill under the top bar with the share done. Pages are shown before it
  // is ready, and search and directions wait for it: window.varuEngine and
  // the "varu-engine" event give them the same state.
  const engine = { pill: null };
  function engineBar(state) {
    if (!engine.pill) {
      if (state.done || state.failed) return;
      const style = document.createElement("style");
      style.textContent = "#varu-engine{position:fixed;left:50%;z-index:1001;width:min(100% - 32px,300px);box-sizing:border-box;padding:12px 16px 14px;"
        + "background:var(--fill-floating,#ffffffe8);-webkit-backdrop-filter:blur(20px) saturate(180%);backdrop-filter:blur(20px) saturate(180%);"
        + "color:var(--text-primary,#1d1d1f);border-radius:var(--radius-card,20px);box-shadow:var(--shadow-floating,0 10px 30px #00000024);"
        + "font:600 15px/1.3 var(--font-body,system-ui,-apple-system,sans-serif);pointer-events:none;transition:opacity .3s,translate .3s;translate:-50% 0}"
        + "#varu-engine.gone{opacity:0;translate:-50% -8px}"
        // A search on the page shows the same progress in its own row: one loader at a time.
        + "body:has(.search-wait) #varu-engine{opacity:0;visibility:hidden}"
        + "#varu-engine p{display:flex;align-items:center;gap:10px;margin:0 0 10px}"
        + "#varu-engine p span{margin-left:auto;font-variant-numeric:tabular-nums;color:var(--text-secondary,#6e6e73)}"
        + "#varu-engine b{flex:none;width:16px;height:16px;border-radius:50%;border:2px solid var(--fill-control,#e8e8ed);border-top-color:var(--green-fill,#0a6b50);animation:varu-spin .8s linear infinite}"
        + "#varu-engine div{height:4px;border-radius:2px;background:var(--fill-control,#e8e8ed);overflow:hidden}"
        + "#varu-engine i{display:block;height:100%;border-radius:2px;background:var(--green-fill,#0a6b50);transform-origin:left;transform:scaleX(0);transition:transform .2s}"
        + "#varu-engine.unknown i{width:40%;transform:none;transition:none;animation:varu-slide 1.4s ease-in-out infinite}"
        + "@keyframes varu-spin{to{rotate:360deg}}@keyframes varu-slide{from{transform:translateX(-100%)}to{transform:translateX(250%)}}"
        + "@media (prefers-reduced-motion:reduce){#varu-engine b{animation:none}#varu-engine.unknown i{width:100%;opacity:.5;animation:none}}";
      const pill = document.createElement("div");
      pill.id = "varu-engine";
      pill.setAttribute("role", "progressbar");
      pill.setAttribute("aria-valuemin", "0");
      pill.setAttribute("aria-valuemax", "100");
      pill.setAttribute("aria-label", t("engine"));
      pill.innerHTML = "<p><b></b><strong></strong><span></span></p><div><i></i></div>";
      pill.querySelector("strong").textContent = t("engine");
      // Under the top bar; on a phone's map, which has none, under the 112 and map buttons.
      const bar = [...document.querySelectorAll(".gnav")].find((n) => n.getBoundingClientRect().height);
      pill.style.top = bar ? `${bar.getBoundingClientRect().bottom + 12}px` : "calc(env(safe-area-inset-top, 0px) + 112px)";
      pill.prepend(style);
      document.body.append(pill);
      engine.pill = pill;
    }
    const { pill } = engine;
    const fill = pill.querySelector("i");
    const share = pill.querySelector("p span");
    if (state.failed) {
      pill.remove();
      engine.pill = null;
    } else if (state.done) {
      pill.classList.remove("unknown");
      pill.setAttribute("aria-valuenow", "100");
      fill.style.transform = "scaleX(1)";
      share.textContent = "100%";
      setTimeout(() => pill.classList.add("gone"), 250);
      setTimeout(() => { pill.remove(); if (engine.pill === pill) engine.pill = null; }, 600);
    } else if (state.total > 0) {
      const part = Math.min(1, state.loaded / state.total);
      pill.classList.remove("unknown");
      pill.setAttribute("aria-valuenow", String(Math.round(part * 100)));
      fill.style.transform = `scaleX(${part})`;
      share.textContent = `${Math.round(part * 100)}%`;
    } else {
      pill.classList.add("unknown");
      pill.removeAttribute("aria-valuenow");
      share.textContent = "";
    }
  }
  let latest = null;
  let liveWaiting = false; // the install banner, held back until Varu is ready
  let engineGiveUp = false; // no word from sw.js (an older one): show it anyway
  let late = false; // not for the first moments: a warm start never shows it
  navigator.serviceWorker?.addEventListener("message", ({ data }) => {
    if (data?.type !== "varu-engine") return;
    const { type, ...state } = data;
    latest = window.varuEngine = state;
    window.dispatchEvent(new CustomEvent("varu-engine", { detail: state }));
    if (late || state.done) engineBar(state);
    if ((state.done || state.failed) && liveWaiting) { liveWaiting = false; live(); }
  });
  navigator.serviceWorker?.controller?.postMessage("varu-engine?");
  setTimeout(() => {
    late = true;
    if (latest && !latest.done) engineBar(latest);
  }, 400);

  // The banner: one line, buttons, and a bar while downloading.
  let banner = null;
  function show(text, buttons = [], progress = null) {
    if (!banner) {
      banner = document.createElement("div");
      banner.setAttribute("role", "status");
      // Above the tab bar, like a phone's snackbar: never over the top bar and its 112 button.
      banner.style.cssText = "position:fixed;z-index:1000;left:50%;transform:translateX(-50%);"
        + "bottom:calc(var(--tabbar, 0px) + 12px);" // the tab bar's height includes the safe area
        + "width:min(100% - 24px, 480px);display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:12px 8px;padding:16px;"
        + "background:var(--fill-floating,#ffffffe8);-webkit-backdrop-filter:blur(20px) saturate(180%);backdrop-filter:blur(20px) saturate(180%);"
        + "color:var(--text-primary,#1d1d1f);border-radius:var(--radius-card,20px);"
        + "box-shadow:var(--shadow-floating,0 10px 30px #00000024);font:15px/1.4 var(--font-body,system-ui,-apple-system,sans-serif)";
      document.body.append(banner);
    }
    const line = Object.assign(document.createElement("span"), { textContent: text });
    line.style.flex = "1 1 100%"; // the text on its own line, the buttons together under it
    const parts = [line, ...buttons.map(([label, primary, onClick]) => {
      const b = Object.assign(document.createElement("button"), { type: "button", textContent: label });
      b.style.cssText = "min-height:44px;padding:0 18px;border:0;border-radius:980px;font:inherit;font-weight:600;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;"
        + `background:${primary ? "var(--green-fill,#0a6b50)" : "var(--fill-control,#7676801f)"};color:${primary ? "var(--text-on-accent,#fff)" : "inherit"}`;
      // A pressed state, as the app's own buttons have.
      b.addEventListener("pointerdown", () => { b.style.filter = "brightness(0.88)"; });
      for (const end of ["pointerup", "pointerleave", "pointercancel"]) b.addEventListener(end, () => { b.style.filter = ""; });
      b.addEventListener("click", onClick);
      return b;
    })];
    if (progress !== null) {
      const track = document.createElement("span");
      track.style.cssText = "flex-basis:100%;height:4px;border-radius:2px;overflow:hidden;background:var(--fill-control,#7676801f)";
      const fill = document.createElement("span");
      fill.style.cssText = `display:block;height:100%;width:${Math.round(progress * 100)}%;background:var(--green-fill,#0a6b50)`;
      track.append(fill);
      parts.push(track);
    }
    banner.replaceChildren(...parts);
  }
  const hide = () => { banner?.remove(); banner = null; };

  async function main() {
    if (!navigator.onLine || !navigator.serviceWorker?.controller) return;
    const worker = new Worker(`${scope}download.js`);
    const ask = (message) => new Promise((resolve) => {
      worker.onmessage = ({ data }) => resolve(data);
      worker.postMessage(message);
    });
    const before = await ask({ status: true });
    if (before.migrated) navigator.serviceWorker.controller.postMessage("reload");
    const last = Number(stored("varu.updateChecked")) || 0;
    if (!before.installed || (!before.pending && Date.now() - last < QUIET_MS)) return worker.terminate();
    // Every country saved, home first.
    const lists = await Promise.all(before.regions.map((id) => fetch(`${scope}data/${id}/files.json`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)));
    if (!lists.length || lists.includes(null)) return worker.terminate();
    store("varu.updateChecked", String(Date.now()));
    const { update, pending } = await ask({ status: true, lists });
    if (!update) return worker.terminate();
    if (update > AUTO && !pending) {
      const go = await new Promise((resolve) => show(t("available", { size: size(update) }),
        [[t("later"), false, () => resolve(false)], [t("update"), true, () => resolve(true)]]));
      if (!go) {
        hide();
        return worker.terminate();
      }
    }
    let drawn = 0;
    const samples = []; // [time, bytes] of the last seconds
    const rate = (fetched) => {
      const now = performance.now();
      samples.push([now, fetched]);
      while (samples.length > 2 && now - samples[0][0] > 5000) samples.shift();
      const perSec = ((fetched - samples[0][1]) * 1000) / (now - samples[0][0] || 1);
      return now - samples[0][0] < 1500 || perSec <= 0 ? ""
        : ` · ${new Intl.NumberFormat(lang(), { maximumFractionDigits: perSec < 1e7 ? 1 : 0 }).format(perSec / 1e6)} MB/s`;
    };
    worker.onmessage = ({ data }) => {
      if ("done" in data) {
        // Only what is fetched counts: files kept from before are counted done at once.
        const fetched = Math.min(update, Math.max(0, data.done - (data.total - update)));
        if (fetched - drawn < 1e6 && fetched < update) return;
        drawn = fetched;
        return show(t("updating", { done: size(fetched), total: size(update), speed: rate(fetched) }), [], fetched / update);
      }
      worker.terminate();
      if (data.error) {
        show(t("failed"));
        setTimeout(hide, 6000);
        return;
      }
      navigator.serviceWorker.controller?.postMessage("reload");
      show(t("done"), [[t("reload"), true, reload]]);
      setTimeout(hide, 10000);
    };
    worker.postMessage({ regions: lists.map((list) => ({ base: new URL(`${scope}data/${list.region}/`, location.href).href, list })) });
  }

  // Varu online (live/<region>/): no updates to check, only the way to
  // install it, that country chosen.
  function live() {
    try { if (sessionStorage.getItem("varu.liveClosed")) return; } catch { /* private mode */ }
    // Not while Varu is still getting ready: one thing at a time.
    if (!latest?.done && !latest?.failed && !engineGiveUp) return;
    liveWaiting = false;
    // On a phone's map the sheet holds the bottom of the screen; Home says it instead.
    if (/map\.html$/.test(location.pathname) && matchMedia("(max-width: 599px)").matches) return;
    show(t("live"), [
      [t("close"), false, () => { hide(); try { sessionStorage.setItem("varu.liveClosed", "1"); } catch { /* private mode */ } }],
      [t("install"), true, () => { location.href = `${scope}install/?region=${encodeURIComponent(region)}`; }],
    ]);
  }

  // A new version of sw.js waits to take over until no page is loading
  // through it (sw.js): ask it when this page goes to the background,
  // which on a phone is the moment an app open for days is idle. Not when
  // the page is left for another, which is then loading.
  let registration = null;
  let leaving = false;
  navigator.serviceWorker?.getRegistration().then((r) => { registration = r; }, () => {});
  addEventListener("pagehide", () => { leaving = true; });
  addEventListener("pageshow", () => { leaving = false; });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && !leaving) registration?.waiting?.postMessage("takeOver");
  });
  // Reloading after an update: with the new sw.js too, if one is waiting.
  async function reload() {
    const waiting = (await navigator.serviceWorker?.getRegistration().catch(() => null))?.waiting;
    if (waiting) {
      await new Promise((resolve) => {
        navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true });
        setTimeout(resolve, 5000);
        waiting.postMessage("takeOverNow");
      });
    }
    location.reload();
  }

  // After the page has drawn, so the check never slows it down.
  if ("live" in document.currentScript.dataset) {
    addEventListener("load", () => { liveWaiting = true; live(); });
    setTimeout(() => { engineGiveUp = true; if (liveWaiting && !latest) live(); }, 3000);
    // The page picks its language after loading: say it again in that one.
    new MutationObserver(() => banner && live()).observe(document.documentElement, { attributeFilter: ["lang"] });
  }
  else addEventListener("load", () => setTimeout(() => main().catch(() => {}), 1500));
})();
