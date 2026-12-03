// Choosing what the map shows: the Layers button, the Layers sheet it opens
// (a floating panel on a wide screen), and the notice when nothing is on.

import { pick, plural, t } from "./common.js";
import { icon } from "./icons.js";
import { disc, GROUPS, sheetOrder } from "./poi-meta.js";
import { tick } from "./ui.js";

const LARGE_TOP = 64; // the large sheet stops below the 112 and Layers row
const MEDIUM_TOP = 200; // the medium one leaves the map above it visible
const SETTLE_MS = 250;
const SLOP = 6;
const FLICK = 0.4; // px per ms
const EASE = "ease-out";
const SHOWN_DISCS = 3;

const $ = (id) => document.getElementById(id);
const el = (tag, className, ...children) => {
  const node = Object.assign(document.createElement(tag), className ? { className } : {});
  node.append(...children);
  return node;
};

/** The pill on the map: the discs of the layers that are on, and "Layers". */
export class LayersButton {
  constructor(lang) {
    this.lang = lang;
  }

  onAdd() {
    this.container = el("div", "maplibregl-ctrl layers-ctrl");
    this.button = el("button", "layers-btn");
    this.button.type = "button";
    this.button.setAttribute("aria-haspopup", "dialog");
    this.button.setAttribute("aria-expanded", "false");
    this.button.setAttribute("aria-controls", "layers-sheet");
    this.discs = el("span", "lb-discs");
    this.button.append(this.discs, el("span", "lb-label", t(this.lang, "layersHead")));
    this.container.append(this.button);
    this.update([]);
    return this.container;
  }

  onRemove() {
    this.container.remove();
  }

  /** `on` is the layers that are on, in the sheet's order. */
  update(on) {
    const lang = this.lang;
    const grey = (...children) => el("span", "disc lb-grey", ...children);
    const discs = [];
    if (!on.length) {
      discs.push(grey(icon("layers")));
    } else if (on.length > SHOWN_DISCS) {
      discs.push(...on.slice(0, SHOWN_DISCS - 1).map((poi) => disc(poi, 28)), grey(`+${on.length - (SHOWN_DISCS - 1)}`));
    } else {
      discs.push(...on.map((poi) => disc(poi, 28)));
    }
    this.discs.replaceChildren(...discs);
    this.button.setAttribute("aria-label", on.length
      ? t(lang, "layersButtonLabel").replace("{n}", on.length).replace("{list}", on.map((poi) => pick(lang, poi.label) || poi.id).join(", "))
      : t(lang, "mapLayers"));
  }
}

/**
 * Builds the Layers sheet and the "all hidden" notice, and keeps them with the
 * layers that are on. `control` is the LayersButton on the map; setOn, hideAll,
 * showAll and restore change the layers (map.js keeps what is remembered).
 * Returns { sync() }, to call whenever the set that is on changes.
 */
export function setUpLayers({ area, control, lang, pois, finland, isOn, setOn, hideAll, showAll, restore }) {
  const sheet = $("layers-sheet");
  const body = $("ls-body");
  const title = $("ls-title");
  const allButton = $("ls-all");
  const phone = window.matchMedia("(max-width: 599px)");
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  const listed = sheetOrder(pois.filter((poi) => poi.count !== 0));
  const rows = new Map();

  // ---------- The list ----------

  function row(poi) {
    const label = pick(lang, poi.label) || poi.id;
    const count = poi.count != null ? plural(lang, "layerPlaces", poi.count) : "";
    const text = el("span", "lr-text", el("span", "lr-name", label));
    if (count) text.append(el("small", "lr-count", count));
    if (poi.id === "shelter-osm") text.append(el("small", "lr-count", t(lang, "finVolunteerNote")));
    const sw = el("span", "sw");
    sw.setAttribute("aria-hidden", "true");
    const button = el("button", "lr-row", disc(poi, 30), text, sw);
    button.type = "button";
    button.setAttribute("role", "switch");
    button.setAttribute("aria-label", count ? `${label}, ${count}` : label);
    button.addEventListener("click", () => {
      tick();
      setOn(poi.id, !isOn(poi.id));
    });
    rows.set(poi.id, { button, sw });
    return button;
  }

  const known = GROUPS.flatMap((g) => g.ids);
  const groups = [...GROUPS, { key: "groupOther", ids: listed.filter((poi) => !known.includes(poi.id)).map((poi) => poi.id) }];
  for (const group of groups) {
    const members = listed.filter((poi) => group.ids.includes(poi.id));
    // A group that lost its main layer says why, with the way on.
    const note = finland && group.key === "groupSafety";
    if (!members.length && !note) continue;
    const section = el("section", "ls-group");
    section.setAttribute("aria-labelledby", `ls-${group.key}`);
    const head = el("h3", "ls-h", t(lang, group.key));
    head.id = `ls-${group.key}`;
    section.append(head);
    if (members.length) section.append(el("div", "ls-list", ...members.map(row)));
    if (note) {
      const link = el("a", "place-link", el("span", "", t(lang, "finLink")), icon("chevron-right"));
      link.href = "ready.html#situation-shelter";
      section.append(el("p", "ls-foot", el("strong", "", `${t(lang, "finTitle")}. `), t(lang, "finBodyNarrow")), link);
    }
    body.append(section);
  }
  if (!listed.length) body.append(el("p", "ls-foot", t(lang, "noLayers")));

  // ---------- The notice ----------

  const notice = el("div", "layers-notice float-chip", icon("eye-off"), el("span", "ln-text", t(lang, "layersHidden")));
  const show = el("button", "ln-show", t(lang, "showLayers"));
  show.type = "button";
  show.addEventListener("click", () => {
    tick();
    restore();
  });
  notice.append(show);
  notice.hidden = true;
  $("layers-notice").append(notice);

  // ---------- Opening, closing and the height ----------

  const mediumAt = () => Math.min(MEDIUM_TOP, area.clientHeight * 0.5) - LARGE_TOP; // from the large top, down
  let state = "closed"; // closed, medium or large
  let y = 0;
  let drag = null;
  let ignoreClick = false;
  let hideTimer = 0;

  const move = (to, ms = 0) => {
    y = to;
    sheet.style.transition = ms && !still.matches ? `transform ${ms}ms ${EASE}` : "none";
    sheet.style.transform = `translateY(${to}px)`;
  };
  const stops = () => [0, mediumAt(), sheet.offsetHeight];

  function settle(to, animate = true) {
    state = to === 0 ? "large" : to === sheet.offsetHeight ? "closed" : "medium";
    sheet.classList.toggle("is-large", state === "large");
    $("ls-grabber").setAttribute("aria-label", t(lang, state === "large" ? "sheetLess" : "sheetMore"));
    move(to, animate ? SETTLE_MS : 0);
    if (state === "closed") {
      hideTimer = setTimeout(() => { sheet.hidden = true; }, still.matches || !animate ? 0 : SETTLE_MS);
    }
  }

  function open() {
    if (state !== "closed" && !sheet.hidden) return;
    clearTimeout(hideTimer);
    sheet.hidden = false;
    if (phone.matches) {
      move(sheet.offsetHeight);
      sheet.getBoundingClientRect(); // so the move up is seen
      settle(mediumAt());
    } else {
      state = "medium";
    }
    control.button.setAttribute("aria-expanded", "true");
    title.focus({ preventScroll: true });
  }

  function close(giveFocus = true) {
    if (sheet.hidden || state === "closed") return;
    if (phone.matches) {
      settle(sheet.offsetHeight);
    } else {
      state = "closed";
      sheet.hidden = true;
    }
    control.button.setAttribute("aria-expanded", "false");
    if (giveFocus) control.button.focus({ preventScroll: true });
  }

  control.button.addEventListener("click", () => (state === "closed" ? open() : close()));
  $("ls-close").addEventListener("click", () => close());
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && state !== "closed") close(); });
  // A tap on the map, or anywhere else outside, closes it; the tap still reaches what is under it.
  document.addEventListener("pointerdown", (e) => {
    if (state === "closed" || sheet.contains(e.target) || control.button.contains(e.target)) return;
    close(false);
  }, true);
  phone.addEventListener("change", () => {
    if (state === "closed") return;
    sheet.style.transform = "";
    if (phone.matches) settle(mediumAt(), false);
  });

  // The sheet follows the finger and settles on large, medium, or closed.
  sheet.addEventListener("pointerdown", (e) => {
    if (!phone.matches || state === "closed" || drag) return;
    if (e.pointerType === "mouse" && !e.target.closest(".ls-top")) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, from: y, active: false, scroller: e.target.closest(".ls-body"), samples: [{ t: e.timeStamp, y: e.clientY }] };
  });
  sheet.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.active) {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
      // Content that has scrolled, or scrolls up on a large sheet, moves first.
      const inside = drag.scroller && (drag.scroller.scrollTop > 0 || (state === "large" && dy < 0));
      if (Math.abs(dx) > Math.abs(dy) || inside) { drag = null; return; }
      drag.active = true;
      sheet.setPointerCapture(e.pointerId);
    }
    drag.samples.push({ t: e.timeStamp, y: e.clientY });
    const raw = drag.from + dy;
    move(raw < 0 ? raw * 0.25 : raw);
  });
  sheet.addEventListener("touchmove", (e) => { if (drag?.active) e.preventDefault(); }, { passive: false });
  const release = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const was = drag;
    drag = null;
    if (!was.active) return;
    ignoreClick = true;
    setTimeout(() => { ignoreClick = false; }, 0);
    const last = was.samples[was.samples.length - 1];
    const first = was.samples.find((s) => last.t - s.t <= 100) ?? last;
    const velocity = e.type === "pointercancel" || last.t <= first.t ? 0 : (last.y - first.y) / (last.t - first.t);
    const at = stops();
    let to;
    if (Math.abs(velocity) > FLICK) {
      const ahead = at.filter((s) => (velocity > 0 ? s > y + 1 : s < y - 1));
      to = ahead.length ? (velocity > 0 ? ahead[0] : ahead[ahead.length - 1]) : (velocity > 0 ? at[2] : at[0]);
    } else {
      to = at.reduce((best, s) => (Math.abs(s - y) < Math.abs(best - y) ? s : best), at[0]);
    }
    if (to === at[2]) control.button.setAttribute("aria-expanded", "false");
    settle(to);
  };
  sheet.addEventListener("pointerup", release);
  sheet.addEventListener("pointercancel", release);
  sheet.addEventListener("click", (e) => { if (ignoreClick) e.stopPropagation(); }, true);
  $("ls-grabber").addEventListener("click", () => {
    if (ignoreClick) return;
    settle(state === "medium" ? 0 : mediumAt());
  });
  new ResizeObserver(() => { if (state === "medium" && phone.matches) settle(mediumAt(), false); }).observe(area);

  allButton.addEventListener("click", () => {
    tick();
    if (listed.some((poi) => isOn(poi.id))) hideAll(); else showAll();
  });

  return {
    sync() {
      for (const [id, { button, sw }] of rows) {
        const on = isOn(id);
        button.setAttribute("aria-checked", String(on));
        sw.setAttribute("aria-checked", String(on));
      }
      const on = listed.filter((poi) => isOn(poi.id));
      control.update(on);
      allButton.textContent = t(lang, on.length ? "hideAll" : "showAll");
      allButton.hidden = !listed.length;
      notice.hidden = on.length > 0 || !listed.length;
      area.classList.toggle("has-notice", !notice.hidden);
    },
  };
}
