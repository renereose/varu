// Sharing this drive with other devices on the Wi-Fi: the control on Home and
// on the Share page, and the "not available" state where a browser or a phone
// cannot share. Styles are in css/share.css.
import { t } from "./common.js";
import { icon } from "./icons.js";
import { createSwitch, inlineError, setBusy } from "./ui.js";

// "Get Varu for a computer": a plain link to the website, which needs the internet.
const DOWNLOAD_URL = "https://renereose.github.io/varu/#download";

// "192.168.1.23:8480", as people type it; the code and the copy button keep the full link.
const bare = (address) => address.replace(/^https?:\/\//, "");

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// Dark modules on white with a 4-module quiet zone, so it scans in dark mode too.
function qrSvg(qrcode, text) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  const size = count + 8;
  let path = "";
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) path += `M${col + 4} ${row + 4}h1v1h-1z`;
    }
  }
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
  svg.setAttribute("shape-rendering", "crispEdges");
  svg.setAttribute("role", "img");
  const bg = document.createElementNS(ns, "rect");
  bg.setAttribute("width", size);
  bg.setAttribute("height", size);
  bg.setAttribute("fill", "#fff");
  const modules = document.createElementNS(ns, "path");
  modules.setAttribute("d", path);
  modules.setAttribute("fill", "#1d1d1f");
  svg.append(bg, modules);
  return svg;
}

let qrLib = null;
async function loadQr() {
  qrLib ??= import("../vendor/qrcode.mjs").then((m) => m.default);
  try {
    return await qrLib;
  } catch (err) {
    qrLib = null;
    throw err;
  }
}

/**
 * Only the desktop app and a drive started on this computer can share. A
 * browser (the web app, Varu online), the Android app and another device
 * opening a shared drive cannot; a launcher older than the switch doesn't say.
 */
export function canShare(status) {
  const web = document.querySelector("script[data-scope]");
  return !web && !window.VaruAndroid && status.remote === false;
}

/** The state shown where sharing is not available: a card with a link to Varu for a computer. */
function unavailable(lang) {
  const phone = Boolean(window.VaruAndroid);
  return el("div", { className: "share-na tile" },
    el("p", { className: "share-na-eyebrow", textContent: t(lang, phone ? "shareNaPhone" : "shareNaBrowser") }),
    el("h3", { textContent: t(lang, "shareNaTitle") }),
    el("p", { className: "share-na-body", textContent: t(lang, phone ? "shareNaBodyPhone" : "shareNaBodyBrowser") }),
    el("a", { className: "share-link", href: DOWNLOAD_URL, rel: "noopener" }, t(lang, "shareNaLink"), icon("chevron-right")));
}

/**
 * Draw the sharing control into `host`. `status` is the first /api/status
 * answer. `variant` is "page" (the Share page: a switch, the address, a copy
 * button) or "home" (a card on the start page). Returns { available } so the
 * page can change what is around it.
 */
export function initShare(host, status, getLang, variant) {
  if (!canShare(status)) {
    host.replaceChildren(unavailable(getLang()));
    return { available: false };
  }

  let error = null; // "shareFailed" or the launcher's own words
  let drawn = 0;
  let busy = false; // one request at a time, so replies can't arrive out of order
  let codeOpen = false; // a phone shows the code on request

  async function call(run) {
    if (busy) return;
    busy = true;
    error = null;
    try {
      await run();
    } catch {
      error = t(getLang(), "shareFailed");
    }
    busy = false;
    render();
  }

  const request = (on) => call(async () => {
    const res = await fetch("api/share", {
      method: "POST",
      headers: { "X-Varu": "1", "Content-Type": "application/json" },
      body: JSON.stringify({ on }),
    });
    if (!res.ok) {
      error = (await res.text()).trim() || t(getLang(), "shareFailed");
      return;
    }
    status = await res.json();
  });

  const reload = () => call(async () => {
    const res = await fetch("api/status");
    if (res.ok) status = await res.json();
  });

  async function drawCode(box, address, label) {
    const turn = ++drawn;
    try {
      const qrcode = await loadQr();
      if (turn !== drawn) return;
      const svg = qrSvg(qrcode, address);
      svg.setAttribute("aria-label", label);
      box.replaceChildren(svg);
    } catch {
      box.hidden = true;
    }
  }

  function copyButton(lang, address) {
    if (!navigator.clipboard?.writeText) return null;
    const label = el("span", { textContent: t(lang, "shareCopy") });
    const button = el("button", { type: "button", className: "share-link" }, icon("copy"), label);
    button.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(address);
        label.textContent = t(lang, "shareCopied");
        setTimeout(() => { label.textContent = t(lang, "shareCopy"); }, 2000);
      } catch { /* the address stays on screen to be typed */ }
    });
    return button;
  }

  function sendButton(lang, address) {
    if (!navigator.share) return null;
    const button = el("button", { type: "button", className: "share-link" }, icon("share"), t(lang, "shareSend"));
    button.addEventListener("click", () => navigator.share({ url: address }).catch(() => {}));
    return button;
  }

  function problem(lang, text, noNetwork) {
    const action = { label: t(lang, "shareRetry"), onClick: reload };
    const box = inlineError({ title: text, action });
    box.classList.add("share-problem");
    if (noNetwork) box.dataset.kind = "no-network";
    return box;
  }

  function addressBlock(lang, addresses) {
    const [first, ...more] = addresses;
    const block = el("div", { className: "share-address" },
      el("p", { className: "share-label", textContent: t(lang, variant === "page" ? "shareOtherDevice" : "shareOpenOrScan") }),
      el("p", { className: "share-url num", textContent: bare(first) }));
    if (more.length) {
      block.append(el("ul", { className: "share-more" }, ...more.map((address) => el("li", { className: "num", textContent: bare(address) }))));
    }
    return block;
  }

  function qrBox(lang, address) {
    const box = el("div", { className: "share-qr" });
    drawCode(box, address, t(lang, "shareCodeFor").replace("{address}", address));
    return box;
  }

  function renderPage(lang) {
    const addresses = status.lan ? (status.addresses ?? []) : [];
    const live = addresses.length > 0;
    const toggle = createSwitch({
      label: t(lang, "shareToggle"),
      checked: status.lan,
      onChange: (on) => request(on),
    });
    toggle.id = "share-switch";
    toggle.setAttribute("aria-describedby", "share-sub");
    const row = el("div", { className: "share-row" },
      el("div", { className: "share-row-text" },
        el("strong", { textContent: t(lang, "shareToggle") }),
        el("span", { id: "share-sub", textContent: t(lang, status.lan ? "shareStateOn" : "shareStateOff") })),
      toggle);
    if (busy) setBusy(toggle, true);

    const body = [row];
    if (error) body.push(problem(lang, error));
    else if (status.lan && !live) body.push(problem(lang, t(lang, "shareNoNetwork"), true));
    if (live) {
      const actions = [copyButton(lang, addresses[0]), sendButton(lang, addresses[0])].filter(Boolean);
      const text = addressBlock(lang, addresses);
      if (actions.length) text.append(el("div", { className: "share-actions" }, ...actions));
      body.push(el("div", { className: "share-live" }, text,
        el("div", { className: "share-code" },
          el("p", { className: "share-label", textContent: t(lang, "shareScan") }),
          qrBox(lang, addresses[0]))));
    } else if (!status.lan) {
      body.push(el("div", { className: "share-explain" },
        el("p", { textContent: t(lang, "shareOffLine1") }),
        el("p", { textContent: t(lang, "shareOffLine2") })));
    }
    return el("div", { className: `share-panel tile${live ? " is-live" : ""}` }, ...body);
  }

  function renderHome(lang) {
    const addresses = status.lan ? (status.addresses ?? []) : [];
    const stop = el("button", { type: "button", className: "share-link", onclick: () => request(false) },
      t(lang, "shareOff"), icon("chevron-right"));
    if (addresses.length > 0) {
      const text = addressBlock(lang, addresses);
      text.append(el("p", { className: "share-hint", textContent: t(lang, "shareStateOnHome") }));
      const code = qrBox(lang, addresses[0]);
      const toggleCode = el("button", { type: "button", className: "btn share-code-toggle" }, t(lang, codeOpen ? "shareHideCode" : "shareShowCode"));
      toggleCode.setAttribute("aria-expanded", String(codeOpen));
      toggleCode.addEventListener("click", () => {
        codeOpen = !codeOpen;
        render();
      });
      const stopBtn = el("button", { type: "button", className: "btn share-stop", onclick: () => request(false) }, t(lang, "shareOff"));
      text.append(el("div", { className: "share-link-row" }, stop));
      const card = el("div", { className: "share-card tile" }, text, code,
        el("div", { className: "share-buttons" }, toggleCode, stopBtn));
      card.classList.toggle("code-open", codeOpen);
      return card;
    }
    const card = el("div", { className: "share-card share-card-off tile" });
    if (error) card.append(problem(lang, error));
    else if (status.lan) {
      card.append(problem(lang, t(lang, "shareNoNetwork"), true), el("div", { className: "share-link-row" }, stop));
    } else {
      const on = el("button", { type: "button", className: "btn btn-primary btn-pill", onclick: () => request(true) }, t(lang, "shareOn"));
      if (busy) setBusy(on, true);
      card.append(el("div", { className: "share-explain" },
        el("p", { textContent: t(lang, "shareOffLine1") }),
        el("p", { textContent: t(lang, "shareOffLine2") })), on);
    }
    return card;
  }

  function render() {
    const lang = getLang();
    const hadFocus = host.contains(document.activeElement) ? document.activeElement.id || document.activeElement.className : null;
    host.replaceChildren(variant === "page" ? renderPage(lang) : renderHome(lang));
    if (hadFocus) {
      const same = hadFocus === "share-switch" ? host.querySelector("#share-switch") : host.querySelector(`[class="${hadFocus}"]`);
      same?.focus();
    }
  }

  render();
  return { available: true };
}
