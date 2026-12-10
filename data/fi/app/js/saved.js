// Saved places on the map: the list in the panel, the pins, the detail in a
// place's card and the dialog that saves, edits and deletes. The data and the
// plan's links are in places.js.

import * as maplibregl from "../vendor/maplibre-gl.mjs";
import { t } from "./common.js";
import { icon } from "./icons.js";
import { metres } from "./nearest.js";
import {
  coords, HAS, hasLabel, KINDS, kindLabel, loadPlaces, newId, placeAt, planRoles, removePlace, roleOf, savePlace, setRoles, sortPlaces,
  subtitle,
} from "./places.js";
import { formatDistance } from "./route.js";

const ROWS = 4; // the list shows this many, or all when asked
const MORE_THAN = 5; // "Show all" appears from one more than this
const LABEL_ZOOM = 12; // names beside the pins show from this zoom
const GPS_MAX_AGE = 5 * 60 * 1000;

const $ = (id) => document.getElementById(id);
const el = (tag, className = "", ...children) => {
  const node = Object.assign(document.createElement(tag), { className });
  node.append(...children);
  return node;
};

/** `routing()` is the route module once there is one (null without road data). */
export function setUpSaved(map, { lang, geolocate, routing }) {
  const box = $("saved-box");
  const list = $("saved-list");
  const allButton = $("saved-all");
  const empty = $("saved-empty");
  const dialog = $("place-dialog");
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  let here = null; // [lon, lat]
  let expanded = false;
  let pins = [];

  // ---------- Where you are, as the nearest list knows it ----------

  const fix = (pos) => {
    here = [pos.coords.longitude, pos.coords.latitude];
    refresh();
  };
  geolocate.on("geolocate", fix);
  const quietly = () => navigator.geolocation?.getCurrentPosition(fix, () => {}, { maximumAge: GPS_MAX_AGE, timeout: 8000 });
  navigator.permissions?.query({ name: "geolocation" }).then((status) => {
    if (status.state === "granted") quietly();
    status.onchange = () => { if (status.state === "granted") quietly(); };
  }).catch(() => {});

  // ---------- The panel's list ----------

  function inkDisc(kind) {
    const disc = el("span", "disc saved-disc", icon(KINDS[kind] ?? "pin"));
    disc.style.setProperty("--size", "30px");
    return disc;
  }

  function row(place) {
    const away = here ? formatDistance(metres(here, [place.lon, place.lat]), lang) : "";
    const sub = subtitle(lang, place);
    const button = el("button", "nr-row", inkDisc(place.kind),
      el("span", "nr-text", el("span", "nr-name", place.name), el("small", "nr-sub", sub)));
    button.type = "button";
    if (away) button.append(el("span", "nr-time num", away));
    button.append(icon("chevron-right"));
    button.setAttribute("aria-label", [place.name, sub, away].filter(Boolean).join(", "));
    button.addEventListener("click", () => open(place));
    const item = document.createElement("li");
    item.append(button);
    return item;
  }

  function paintList() {
    const places = sortPlaces(loadPlaces(), lang, here);
    box.hidden = false;
    list.hidden = places.length === 0;
    empty.hidden = places.length > 0;
    $("saved-here").hidden = !here;
    const folds = places.length > MORE_THAN;
    allButton.hidden = !folds;
    allButton.setAttribute("aria-expanded", String(expanded));
    allButton.textContent = expanded ? t(lang, "spShowFewer") : t(lang, "spShowAll").replace("{n}", places.length.toLocaleString(lang));
    list.replaceChildren(...(folds && !expanded ? places.slice(0, ROWS) : places).map(row));
    return places;
  }

  allButton.addEventListener("click", () => {
    expanded = !expanded;
    paintList();
  });
  $("saved-here").addEventListener("click", () => {
    if (here) save({ lngLat: here, name: "", address: "", kind: "other" }, $("saved-here"));
  });

  // ---------- Pins ----------

  function pinFor(place) {
    const button = el("button", "saved-pin");
    button.type = "button";
    button.setAttribute("aria-label", t(lang, "spPinLabel").replace("{name}", place.name));
    // The teardrop of the green pin, in ink, with the kind in its head.
    button.innerHTML = '<svg viewBox="0 0 24 32" aria-hidden="true"><path d="M12 1C5.9 1 1 5.9 1 12c0 8.3 11 19 11 19s11-10.7 11-19C23 5.9 18.1 1 12 1z"/></svg>';
    button.append(el("span", "saved-glyph", icon(KINDS[place.kind] ?? "pin")), el("span", "saved-label", place.name));
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      open(place);
    });
    return new maplibregl.Marker({ element: button, anchor: "bottom" }).setLngLat([place.lon, place.lat]).addTo(map);
  }

  function paintPins(places) {
    for (const pin of pins) pin.remove();
    pins = places.map(pinFor);
  }

  const labels = () => map.getContainer().classList.toggle("saved-labels-off", map.getZoom() < LABEL_ZOOM);
  map.on("zoom", labels);
  labels();

  function refresh() {
    paintPins(paintList());
  }
  window.addEventListener("varu-places", refresh);
  window.addEventListener("storage", (event) => { if (event.key === null || event.key === "varu.places" || event.key === "varu.plan") refresh(); });
  refresh();

  // ---------- A saved place's card ----------

  function detail(place) {
    const root = el("div", "sd");
    const status = el("p", "sr-only");
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    const canCopy = Boolean(navigator.clipboard?.writeText);
    const field = (key, value) => {
      const body = el("div", "sd-text", el("small", "", t(lang, key)), el("span", "", value));
      const item = el("div", "sd-row", body);
      if (canCopy) {
        const copy = el("button", "link sd-copy", t(lang, "spCopy"));
        copy.type = "button";
        copy.addEventListener("click", () => {
          navigator.clipboard.writeText(value).then(() => {
            status.textContent = t(lang, "spCopied");
            copy.textContent = t(lang, "spCopied");
            setTimeout(() => { copy.textContent = t(lang, "spCopy"); status.textContent = ""; }, 1800);
          }, () => {});
        });
        item.append(copy);
      }
      return item;
    };
    root.append(el("div", "sd-group", ...(place.address ? [field("spAddress", place.address)] : []), field("spCoords", coords(place))));
    if (place.has.length) {
      root.append(el("div", "sd-block", el("p", "place-label sd-label", t(lang, "spHas")),
        el("ul", "sd-chips", ...place.has.map((id) => el("li", "sd-chip", icon(HAS[id]), hasLabel(lang, id))))));
    }
    const { name, phone } = place.contact;
    if (name || phone) {
      const text = el("div", "sd-text", ...(name ? [el("span", "", name)] : []));
      if (phone) {
        const link = el("a", "sd-phone num", phone);
        link.href = `tel:${phone.replace(/[^\d+]/g, "")}`;
        text.append(link);
      }
      const call = el("a", "sd-call", icon("phone"));
      call.href = `tel:${phone.replace(/[^\d+]/g, "")}`;
      call.setAttribute("aria-label", `${t(lang, "planPhone")}: ${phone}`);
      root.append(el("div", "sd-group sd-contact", text, ...(phone ? [call] : [])));
    }
    if (place.notes.trim()) {
      root.append(el("div", "sd-group sd-note", el("small", "", t(lang, "planNotes")), el("p", "sd-notes", place.notes)));
    }
    root.append(status);
    return root;
  }

  function fly(lngLat) {
    const to = { center: lngLat, zoom: Math.max(map.getZoom(), 15) };
    if (still.matches) map.jumpTo(to); else map.flyTo(to);
  }

  // Its card, with the way there. Without road data there is no card: the map
  // goes there and the dialog opens to edit it.
  function open(place, opener = null) {
    const lngLat = [place.lon, place.lat];
    fly(lngLat);
    const r = routing();
    if (!r) return edit(place, opener);
    const type = kindLabel(lang, place.kind);
    r.select({ lngLat, name: place.name, address: place.address }, {
      label: type, type, icon: KINDS[place.kind] ?? "pin", color: "var(--text-primary)", glyph: "var(--surface-base)",
      detail: detail(place), edit: (button) => edit(place, button),
    });
  }

  // ---------- The dialog ----------

  const form = $("pd-form");
  const fields = {
    name: $("pd-name"), notes: $("pd-notes"), contactName: $("pd-contact-name"), contactPhone: $("pd-contact-phone"),
  };
  const kindBox = $("pd-kinds");
  const hasBox = $("pd-has");
  const roleBoxes = { near: $("pd-near"), far: $("pd-far") };
  fields.notes.placeholder = t(lang, "spNotesHint");
  fields.contactName.placeholder = t(lang, "planName");
  fields.contactPhone.placeholder = t(lang, "planPhone");

  const chip = (type, name, value, iconName, label) => {
    const input = el("input", "chip-input");
    input.type = type;
    input.name = name;
    input.value = value;
    const face = el("span", "chip-face", icon(iconName), label);
    return el("label", "chip", input, face);
  };
  kindBox.replaceChildren(...Object.keys(KINDS).map((id) => chip("radio", "kind", id, KINDS[id], kindLabel(lang, id))));
  hasBox.replaceChildren(...Object.keys(HAS).map((id) => chip("checkbox", "has", id, HAS[id], hasLabel(lang, id))));
  const checked = (box) => [...box.querySelectorAll("input:checked")].map((input) => input.value);

  let editing = null; // the saved place being edited
  let draft = null; // where and what a new place starts as: { lngLat, name, address, kind }
  let opener = null;

  // The place that holds a role now, other than this one: its name shows as a grey value.
  function showRoleOwners() {
    const roles = planRoles();
    const all = loadPlaces();
    const mine = editing?.id;
    for (const role of ["near", "far"]) {
      const owner = roles[role] && roles[role] !== mine ? all.find((p) => p.id === roles[role]) : null;
      $(`pd-${role}-other`).textContent = owner?.name ?? "";
    }
  }

  function showFooter(confirming) {
    $("pd-foot").hidden = confirming;
    $("pd-confirm").hidden = !confirming;
    if (confirming) $("pd-confirm-no").focus(); else $("pd-save").focus();
  }

  function fill() {
    const point = editing ? { lon: editing.lon, lat: editing.lat } : { lon: draft.lngLat[0], lat: draft.lngLat[1] };
    const address = editing ? editing.address : draft.address;
    $("pd-title").textContent = t(lang, editing ? "spEditPlace" : "spSavePlace");
    $("pd-address").textContent = address;
    $("pd-address").hidden = !address;
    $("pd-coords").textContent = coords(point);
    const source = editing ?? { name: draft.name, kind: draft.kind, notes: "", contact: { name: "", phone: "" }, has: [] };
    fields.name.value = source.name;
    fields.notes.value = source.notes;
    fields.contactName.value = source.contact.name;
    fields.contactPhone.value = source.contact.phone;
    for (const input of kindBox.querySelectorAll("input")) input.checked = input.value === source.kind;
    for (const input of hasBox.querySelectorAll("input")) input.checked = source.has.includes(input.value);
    const role = editing ? roleOf(editing.id) : null;
    roleBoxes.near.checked = role === "near";
    roleBoxes.far.checked = role === "far";
    showRoleOwners();
    $("pd-more").open = Boolean(editing && (source.contact.name || source.contact.phone || source.has.length));
    $("pd-delete").hidden = !editing;
    $("pd-error").hidden = true;
    showFooter(false);
  }

  function show() {
    fill();
    dialog.showModal();
    fields.name.focus();
    fields.name.select();
  }

  /** The dialog for a point: `spec` is { lngLat, name, address, kind }. */
  function save(spec, from = null) {
    editing = null;
    draft = spec;
    opener = from;
    show();
  }

  function edit(place, from = null) {
    editing = place;
    draft = null;
    opener = from;
    show();
  }

  // One role per place: choosing one lets go of the other.
  for (const [role, input] of Object.entries(roleBoxes)) {
    input.addEventListener("change", () => {
      if (input.checked) roleBoxes[role === "near" ? "far" : "near"].checked = false;
    });
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!fields.name.value.trim()) {
      fields.name.value = "";
      fields.name.reportValidity();
      return;
    }
    const id = editing?.id ?? newId();
    const lon = editing?.lon ?? draft.lngLat[0];
    const lat = editing?.lat ?? draft.lngLat[1];
    const place = {
      id, lon, lat,
      name: fields.name.value.trim(),
      kind: checked(kindBox)[0] ?? "other",
      address: editing?.address ?? draft.address ?? "",
      notes: fields.notes.value.trim(),
      contact: { name: fields.contactName.value.trim(), phone: fields.contactPhone.value.trim() },
      has: checked(hasBox),
    };
    const wanted = { near: roleBoxes.near.checked, far: roleBoxes.far.checked };
    const roleNow = roleOf(id);
    const roleChanged = (roleNow === "near") !== wanted.near || (roleNow === "far") !== wanted.far;
    if (!savePlace(place) || (roleChanged && !setRoles(id, wanted))) {
      $("pd-error").textContent = t(lang, "spFailed");
      $("pd-error").hidden = false;
      return;
    }
    dialog.close();
    open(loadPlaces().find((p) => p.id === id), opener);
  });

  $("pd-delete").addEventListener("click", () => {
    $("pd-confirm-text").textContent = t(lang, "spConfirmDelete").replace("{name}", editing.name);
    $("pd-confirm-plan").hidden = !roleOf(editing.id);
    showFooter(true);
  });
  $("pd-confirm-no").addEventListener("click", () => showFooter(false));
  $("pd-confirm-yes").addEventListener("click", () => {
    const gone = editing;
    if (!removePlace(gone.id)) {
      $("pd-confirm-text").textContent = t(lang, "spFailed");
      $("pd-confirm-plan").hidden = true;
      return;
    }
    dialog.close();
    const r = routing();
    const at = r?.dest();
    if (at && at[0] === gone.lon && at[1] === gone.lat) r.close();
  });

  $("pd-cancel").addEventListener("click", () => dialog.close());
  $("pd-close").addEventListener("click", () => dialog.close());
  // The backdrop is the dialog itself: a press that starts and ends on it closes.
  let pressed = false;
  dialog.addEventListener("pointerdown", (event) => { pressed = event.target === dialog; });
  dialog.addEventListener("click", (event) => { if (pressed && event.target === dialog) dialog.close(); });
  dialog.addEventListener("close", () => {
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  });

  // map.html?place=<id>, from My plan: that place's card.
  const wantedId = new URLSearchParams(location.search).get("place");

  return {
    save,
    edit,
    at: (lngLat) => placeAt(lngLat),
    ready() {
      const wanted = wantedId && loadPlaces().find((p) => p.id === wantedId);
      if (wanted) open(wanted);
    },
  };
}
