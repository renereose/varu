// A phone's bottom sheet: it follows the finger and settles on one of four
// heights, the last one off screen. A wide screen keeps the floating panel; none of this runs there.
import { t } from "./common.js";
import { icon } from "./icons.js";
import { tick } from "./ui.js";

const GAP = 56; // the map peeks above the full sheet, and the 112 button stays clear
const EXTRA = 48; // the sheet runs this far below the screen, so a rubber band shows no gap
const SLOP = 6; // a move shorter than this is a tap; its direction is decided after it
const FLICK = 0.4; // px per ms: faster than this moves on to the next height
const SETTLE_MS = 280;
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const COLLAPSED = 0;
const HALF = 1;
const PIN_GAP = 8;
const FULL = 2;
const HIDDEN = 3; // off screen: the whole map and the tab bar

export function setUpSheet({ map, area, panel, lang }) {
  const phone = window.matchMedia("(max-width: 599px)");
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  const grabber = panel.querySelector(".sheet-grabber");
  const input = document.getElementById("search-input");
  const navigating = () => document.body.classList.contains("navigating");
  let snap = HALF;
  let before = null; // the height to go back to when searching ends
  let y = 0;
  let drag = null;
  let ignoreClick = false;
  let beforeCard = null; // the height to go back to when the card closes, if it opened the sheet

  // How much of the sheet shows at each height, from the screen's bottom edge up.
  // An iPhone's status bar sits over the top of the map: the full sheet stops below it too.
  const safeTop = () => parseFloat(getComputedStyle(area).getPropertyValue("--safe-top")) || 0;
  const full = () => area.clientHeight - GAP - safeTop();
  const shown = (i) => [area.clientHeight * 0.25, area.clientHeight * 0.5, full(), 0][i];
  const offset = (i) => full() - shown(i);

  // A round button under Locate, for while the sheet is off screen.
  const search = Object.assign(document.createElement("div"), { className: "maplibregl-ctrl maplibregl-ctrl-group search-ctrl", hidden: true });
  const searchButton = Object.assign(document.createElement("button"), { type: "button", title: t(lang, "showSearch") });
  searchButton.setAttribute("aria-label", t(lang, "showSearch"));
  searchButton.append(icon("search"));
  searchButton.addEventListener("click", () => settle(COLLAPSED));
  search.append(searchButton);
  map.addControl({ onAdd: () => search, onRemove: () => search.remove() }, "top-right");

  const move = (to, ms = 0) => {
    y = to;
    panel.style.transition = ms ? `transform ${ms}ms ${EASE}` : "none";
    panel.style.setProperty("--sheet-y", `${to}px`);
  };

  // The map keeps clear of the sheet at the height it settles on, not at every
  // frame of the move. The route and the layer count read it too.
  const place = () => {
    const away = phone.matches && !navigating() && snap === HIDDEN;
    // Off screen it must not take focus; the Search button is the way back.
    panel.inert = away;
    search.hidden = !away;
    // A full sheet covers the map: the attribution stays under it, not up by the 112 button.
    const height = !phone.matches ? 0 : navigating() ? panel.offsetHeight : Math.min(shown(snap), area.clientHeight * 0.5);
    if (phone.matches && !navigating()) panel.dataset.shown = String(shown(snap)); else delete panel.dataset.shown;
    area.style.setProperty("--below", `${height}px`);
    area.style.setProperty("--toast-bottom", `${height + 12}px`);
  };

  const settle = (i, animate = true) => {
    if (animate && i !== snap) tick();
    snap = i;
    panel.classList.toggle("sheet-full", i === FULL);
    grabber.setAttribute("aria-expanded", String(i !== COLLAPSED));
    grabber.setAttribute("aria-label", t(lang, i === COLLAPSED ? "sheetMore" : "sheetLess"));
    move(offset(i), animate && !still.matches ? SETTLE_MS : 0);
    place();
  };

  // Lay the sheet out for the screen it is on now.
  const fit = () => {
    if (!phone.matches) {
      panel.style.removeProperty("--sheet-y");
      panel.style.removeProperty("transition");
      area.style.removeProperty("--sheet-h");
      place();
      return;
    }
    area.style.setProperty("--sheet-h", `${full() + EXTRA}px`);
    settle(snap, false);
  };

  // The height nearest to where the sheet is, or the next one on when it is flicked.
  const target = (velocity) => {
    // Top to bottom of the screen.
    const stops = [FULL, HALF, COLLAPSED, HIDDEN];
    if (Math.abs(velocity) > FLICK) {
      const below = stops.filter((i) => offset(i) > y + 1);
      const above = stops.filter((i) => offset(i) < y - 1);
      if (velocity > 0) return below.length ? below[0] : HIDDEN;
      return above.length ? above[above.length - 1] : FULL;
    }
    return stops.reduce((best, i) => (Math.abs(offset(i) - y) < Math.abs(offset(best) - y) ? i : best), FULL);
  };

  // Past the top or the bottom the sheet still follows, but with less and less of the finger.
  const band = (raw) => {
    const top = 0;
    const bottom = offset(HIDDEN);
    const give = (over) => 120 * (1 - 1 / (over * 0.55 / 120 + 1));
    return raw < top ? top - give(top - raw) : raw > bottom ? bottom + give(raw - bottom) : raw;
  };

  panel.addEventListener("pointerdown", (e) => {
    if (!phone.matches || navigating() || drag) return;
    if (e.pointerType === "mouse" && !e.target.closest(".sheet-grabber")) return;
    // While the keyboard is up, a finger on the results or the card is a tap or a scroll of
    // the list: closing the keyboard moves the screen under it, which must not read as a drag.
    if (document.activeElement === input && e.target.closest(".map-body, .map-find") && !e.target.closest(".sheet-grabber")) return;
    drag = {
      id: e.pointerId, x: e.clientX, y: e.clientY, from: y, active: false,
      scroller: e.target.closest(".map-body, .map-find"), samples: [{ t: e.timeStamp, y: e.clientY }],
    };
  });

  panel.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.active) {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
      // Sideways is the chips' to scroll. Inside content that has scrolled, or
      // that scrolls up from a full sheet, the content moves first.
      const inside = drag.scroller && (drag.scroller.scrollTop > 0 || (snap === FULL && dy < 0));
      if (Math.abs(dx) > Math.abs(dy) || inside) { drag = null; return; }
      drag.active = true;
      panel.setPointerCapture(e.pointerId);
    }
    drag.samples.push({ t: e.timeStamp, y: e.clientY });
    move(band(drag.from + dy));
  });

  // A touch move that has become a drag must not also scroll the page.
  panel.addEventListener("touchmove", (e) => { if (drag?.active) e.preventDefault(); }, { passive: false });

  const release = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const was = drag;
    drag = null;
    if (!was.active) return;
    // The speed over the last moments of the move, positive going down.
    const last = was.samples[was.samples.length - 1];
    const first = was.samples.find((s) => last.t - s.t <= 100) ?? last;
    const velocity = last.t > first.t ? (last.y - first.y) / (last.t - first.t) : 0;
    const to = e.type === "pointercancel" ? target(0) : target(velocity);
    // Swiping the card down to the bottom closes it, like its X. The click
    // goes first: once ignoreClick is set the panel swallows clicks.
    if ((to === COLLAPSED || to === HIDDEN) && !$route().hidden && !navigating()) {
      const opened = beforeCard !== null;
      document.getElementById("route-clear").click();
      ignoreClick = true;
      setTimeout(() => { ignoreClick = false; }, 0);
      // A sheet the card opened goes back down; one that was already up goes back to where the drag began.
      const back = [COLLAPSED, HALF, FULL].find((i) => Math.abs(offset(i) - was.from) < 1) ?? HALF;
      settle(opened ? COLLAPSED : back);
      return;
    }
    ignoreClick = true;
    setTimeout(() => { ignoreClick = false; }, 0);
    settle(to);
  };
  panel.addEventListener("pointerup", release);
  panel.addEventListener("pointercancel", release);

  // A tap, Enter or Space on the grip. A tap goes between collapsed and half;
  // the keyboard also reaches full.
  grabber.addEventListener("click", (e) => {
    if (ignoreClick) return;
    const next = snap === COLLAPSED ? HALF : e.detail === 0 && snap === HALF ? FULL : COLLAPSED;
    settle(next);
  });
  panel.addEventListener("click", (e) => { if (ignoreClick) e.stopPropagation(); }, true);

  panel.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && e.target !== input && snap !== COLLAPSED && snap !== HIDDEN && phone.matches) settle(COLLAPSED);
  });

  // Focus that lands where the sheet hides its content opens it.
  panel.addEventListener("focusin", (e) => {
    if (!phone.matches || snap !== COLLAPSED || navigating() || e.target === grabber) return;
    if (e.target.getBoundingClientRect().bottom > area.getBoundingClientRect().bottom) settle(HALF);
  });

  // iOS scrolls the page to a focused input, and the map page is never to scroll: put it back.
  const home = () => {
    if (!phone.matches) return;
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
    const root = document.scrollingElement;
    if (root && (root.scrollTop || root.scrollLeft)) { root.scrollTop = 0; root.scrollLeft = 0; }
  };
  // The keyboard covers the foot of a full sheet: the results stop above it.
  const keyboard = () => {
    const vv = window.visualViewport;
    const hidden = vv && phone.matches && area.classList.contains("is-searching")
      ? Math.max(0, area.getBoundingClientRect().bottom - (vv.offsetTop + vv.height)) : 0;
    panel.style.setProperty("--keyboard", `${Math.round(hidden)}px`);
  };
  const viewport = () => { home(); keyboard(); };
  window.addEventListener("scroll", home, { passive: true });
  window.visualViewport?.addEventListener("resize", viewport);
  window.visualViewport?.addEventListener("scroll", viewport);
  input?.addEventListener("blur", () => { home(); setTimeout(viewport, 0); });

  // Searching opens the sheet up at once, so the input is already where it ends up when
  // the keyboard comes. Ending it puts the sheet back; a picked place shows on the map, not under a full sheet.
  new MutationObserver(() => {
    if (!phone.matches) return;
    if (area.classList.contains("is-searching")) {
      if (before === null) before = snap;
      settle(FULL, false);
      home();
    } else if (before !== null) {
      settle(before === FULL ? HALF : before);
      before = null;
    }
    keyboard();
  }).observe(area, { attributes: true, attributeFilter: ["class"] });

  // A route or place appearing in a collapsed sheet opens it to the card, and closing the card puts it back.
  new MutationObserver(() => {
    if (!phone.matches) return;
    if (!$route().hidden) {
      if ((snap === COLLAPSED || snap === HIDDEN) && beforeCard === null) {
        beforeCard = snap;
        settle(HALF);
      }
    } else if (beforeCard !== null) {
      if (snap === HALF) settle(beforeCard);
      beforeCard = null;
    }
  }).observe($route(), { attributes: true, attributeFilter: ["hidden"] });

  // The Map tab, pressed on the map, brings a hidden sheet back.
  document.querySelector('.tabbar a[href="map.html"]')?.addEventListener("click", (e) => {
    if (!phone.matches || snap !== HIDDEN || navigating()) return;
    e.preventDefault();
    e.stopPropagation();
    settle(COLLAPSED);
  });

  new MutationObserver(place).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  new ResizeObserver(fit).observe(area);
  new ResizeObserver(place).observe(panel);
  phone.addEventListener("change", fit);
  fit();
}

function $route() { return document.getElementById("route-panel"); }

// How far down the map the top-right buttons reach, so a fitted route stays clear of them.
export function topRightClear(map) {
  const top = map.getContainer().getBoundingClientRect().top;
  const parts = document.querySelectorAll(".maplibregl-ctrl-top-right, .layers-btn");
  return Math.max(0, ...[...parts].map((n) => n.getBoundingClientRect().bottom - top));
}

// The top padding of a phone fit: below those buttons plus room for a pin, unless that leaves no map to fit in.
export function phoneTop(map, room, least, bottom) {
  const wanted = Math.max(least, Math.ceil(topRightClear(map)) + room + PIN_GAP);
  return wanted + bottom > map.getContainer().clientHeight - 80 ? least : wanted;
}

// How much of the map the sheet covers, for the padding of a move to fit a route in.
// A tall sheet counts as half: the map is not fitted into a sliver.
export function sheetCover(panel) {
  if (panel.dataset.shown === undefined) return panel.offsetHeight;
  return Math.min(Number(panel.dataset.shown), panel.parentElement.clientHeight * 0.5);
}
