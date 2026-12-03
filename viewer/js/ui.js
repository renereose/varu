// Small controls the pages share: the switch, loading and disabled states,
// the inline error and the toast. Styles are in css/app.css.

import { icon } from "./icons.js";

// A short tick under the finger on Android, for the moments that matter: a
// sheet settling, a switch, starting navigation. Nothing for reduced motion.
export function tick() {
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) navigator.vibrate?.(10);
}

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/** Mark a button as working (a small spinner; the label should say what is happening) or done. */
export function setBusy(button, busy) {
  if (busy) button.setAttribute("aria-busy", "true"); else button.removeAttribute("aria-busy");
}

/** Disable a control the accessible way: dimmed, not clickable, still in the page. */
export function setDisabled(control, disabled) {
  if (disabled) control.setAttribute("aria-disabled", "true"); else control.removeAttribute("aria-disabled");
}

/**
 * A switch: <button role="switch" aria-checked>. Space and Enter toggle it, as
 * on any button. `onChange(checked)` may return a promise: the switch is busy
 * until it settles and goes back if it rejects.
 */
export function createSwitch({ label, checked = false, onChange = () => {} }) {
  const sw = el("button", { type: "button", className: "sw" });
  sw.setAttribute("role", "switch");
  sw.setAttribute("aria-label", label);
  const set = (value) => sw.setAttribute("aria-checked", String(value));
  set(checked);
  sw.addEventListener("click", async () => {
    if (sw.getAttribute("aria-disabled") === "true" || sw.hasAttribute("aria-busy")) return;
    const next = sw.getAttribute("aria-checked") !== "true";
    tick();
    set(next);
    setBusy(sw, true);
    try {
      await onChange(next);
    } catch {
      set(!next);
    } finally {
      setBusy(sw, false);
    }
  });
  sw.setChecked = set;
  return sw;
}

function message({ title, reason, action }) {
  const text = el("div", { className: "ie-text" }, el("strong", { textContent: title }));
  if (reason) text.append(el("span", { textContent: reason }));
  if (action) text.append(el("button", { type: "button", className: "ie-action", textContent: action.label, onclick: action.onClick }));
  return text;
}

/**
 * The error that stays under the control that failed: { title, reason, action: { label, onClick } }.
 * Remove it (element.remove()) when the next attempt succeeds or the input changes.
 */
export function inlineError(options) {
  const box = el("div", { className: "inline-error" }, icon("circle-alert"), message(options));
  box.setAttribute("role", "alert");
  return box;
}

let current = null;

/** Close the toast, if one is showing. */
export function clearToast() {
  if (!current) return;
  document.removeEventListener("keydown", current.onKey);
  current.box.remove();
  current = null;
}

/**
 * A toast over the map (`host` is a positioned element): one at a time, until
 * closed or cleared. Esc or the close button closes it and focus goes back to
 * `returnFocus`. { title, reason, closeLabel, returnFocus }.
 */
export function showToast(host, { title, reason, closeLabel, returnFocus }) {
  clearToast();
  const close = () => {
    clearToast();
    returnFocus?.focus();
  };
  const button = el("button", { type: "button", className: "toast-close", onclick: close }, icon("x"));
  button.setAttribute("aria-label", closeLabel);
  const box = el("div", { className: "toast float-chip" }, icon("circle-alert"), message({ title, reason }), button);
  box.setAttribute("role", "alert");
  const onKey = (event) => { if (event.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  host.append(box);
  current = { box, onKey };
  return box;
}
