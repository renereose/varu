// My plan: the family's contacts, meeting places and notes, typed beside the
// printable sheet that fills in as they type (what you see is what prints).
// The plan lives in this browser's localStorage under "varu.plan" and nowhere
// else; the sheet also carries the radio transmitters picked on radio.html.

import { store, t } from "./common.js";
import { $, el, guideSource, mhz, PLAN_KEY, pickedRow, readJson, startPage, stationRows } from "./guide-data.js";
import { icon } from "./icons.js";
import { coords, KINDS, kindLabel, loadPlaces, sortPlaces } from "./places.js";

const { manifest, lang } = await startPage("navMyPlan");

const rawPlan = readJson(PLAN_KEY, {});
const plan = rawPlan && typeof rawPlan === "object" && !Array.isArray(rawPlan) ? rawPlan : {};
plan.contacts = Array.isArray(plan.contacts)
  ? plan.contacts.filter((c) => c && typeof c === "object" && !Array.isArray(c)) : [];
const save = () => store(PLAN_KEY, JSON.stringify(plan));
const text = (value) => (typeof value === "string" ? value : "");

// The saved places the meeting places can be picked from, and the two links in the plan.
const places = sortPlaces(loadPlaces(), lang);
const hasMap = Boolean(manifest.map);
const ROLES = { near: ["nearPlace", "planMeetNear"], far: ["farPlace", "planMeetFar"] };
// A link to a place that is gone (deleted elsewhere) counts as none: the typed text stands.
const linked = (role) => places.find((p) => p.id === text(plan[ROLES[role][0]])) ?? null;

// ---------- The sheet ----------

// "Vikerraadio 104.1 FM · Raadio 4 94.5 FM": the transmitter picked for each station.
let radioLine = "";
const sheet = $("plan-sheet");

// An empty field is a ruled line, so the printout can be filled in by hand.
const field = (key, label) => el("section", { className: "sh-block" },
  el("h3", { textContent: label }),
  el("p", { className: `sh-text${text(plan[key]).trim() ? "" : " blank"}`, textContent: text(plan[key]) }));

// A linked meeting place prints with its address and coordinates; otherwise what was typed.
function meeting(role) {
  const place = linked(role);
  if (!place) return field(role, t(lang, ROLES[role][1]));
  return el("section", { className: "sh-block" },
    el("h3", { textContent: t(lang, ROLES[role][1]) }),
    el("div", { className: "sh-place" },
      el("strong", { textContent: place.name }),
      ...(place.address ? [el("p", { textContent: place.address })] : []),
      el("p", { className: "num", textContent: coords(place) })));
}

const SHEET_PLACES = 8;

// Each place on a line of its own, name and coordinates, and under it what it is. Notes and contacts' names stay off the paper.
function ourPlaces() {
  const shown = places.slice(0, SHEET_PLACES);
  return el("section", { className: "sh-block" },
    el("h3", { textContent: t(lang, "spOurPlaces") }),
    el("ul", { className: "sh-places" }, ...(shown.length ? shown : [{}, {}]).map((p) => (p.name === undefined
      ? el("li", { className: "blank" })
      : el("li", {},
        el("div", { className: "sh-line" }, el("strong", { textContent: p.name }), el("span", { className: "num", textContent: coords(p) })),
        el("p", { className: "sh-sub", textContent: [kindLabel(lang, p.kind), p.address, p.contact.phone].filter(Boolean).join(" · ") }))))));
}

function renderSheet() {
  const filled = plan.contacts.filter((c) => text(c.name).trim() || text(c.phone).trim());
  const date = new Date().toLocaleDateString(lang === "en" ? "en-GB" : lang, { day: "numeric", month: "short", year: "numeric" });
  sheet.replaceChildren(
    el("header", { className: "sh-head" },
      el("div", {}, el("h2", { textContent: t(lang, "planSheetTitle") }),
        el("p", { textContent: t(lang, "planSheetPrinted").replace("{date}", date) })),
      el("span", { className: "sh-112", textContent: "112" })),
    el("section", { className: "sh-block" },
      el("h3", { textContent: t(lang, "planContacts") }),
      el("ul", { className: "sh-contacts" }, ...(filled.length ? filled : [{}, {}]).map((c) => el("li", { className: c.name || c.phone ? "" : "blank" },
        el("span", { textContent: text(c.name) }), el("span", { className: "num", textContent: text(c.phone) }))))),
    meeting("near"),
    meeting("far"),
    ourPlaces(),
    field("docs", t(lang, "planDocs")),
    field("notes", t(lang, "planNotes")),
    ...(radioLine ? [el("p", { className: "sh-radio" }, icon("radio"), el("span", { textContent: radioLine }))] : []));
}

// ---------- The form ----------

for (const input of document.querySelectorAll("[data-key]")) {
  input.value = text(plan[input.dataset.key]);
  input.addEventListener("input", () => { plan[input.dataset.key] = input.value; save(); renderSheet(); });
}

const contactList = $("contacts");
const dot = (name) => el("span", { className: "dot" }, icon(name));
const disc = (kind) => el("span", { className: "plan-disc" }, icon(KINDS[kind] ?? "pin"));

// ---------- The meeting places ----------

const meetBoxes = { near: $("meet-near"), far: $("meet-far") };
const changing = { near: false, far: false };

function renderMeet(role) {
  const [link, labelKey] = ROLES[role];
  const place = linked(role);
  const label = el("span", { className: "label", id: `plan-${role}-label`, textContent: t(lang, labelKey) });
  const parts = [label];
  const select = () => {
    const choose = el("select", { className: "meet-select" },
      el("option", { value: "", textContent: t(lang, "spTypeIt") }),
      ...places.map((p) => el("option", { value: p.id, textContent: p.name, selected: p.id === place?.id })));
    choose.setAttribute("aria-labelledby", label.id);
    choose.addEventListener("change", () => {
      // A place holds one role: choosing it here lets go of it in the other field.
      const other = ROLES[role === "near" ? "far" : "near"][0];
      if (choose.value) {
        plan[link] = choose.value;
        if (plan[other] === choose.value) delete plan[other];
      } else {
        delete plan[link];
      }
      changing[role] = false;
      save();
      renderMeet("near");
      renderMeet("far");
      renderSheet();
      meetBoxes[role].querySelector(choose.value ? ".meet-change" : "input")?.focus();
    });
    return choose;
  };
  if (place) {
    const change = el("button", { type: "button", className: "meet-change", textContent: t(lang, "spChange") });
    change.setAttribute("aria-label", `${t(lang, "spChange")}: ${t(lang, labelKey)}`);
    change.addEventListener("click", () => {
      changing[role] = true;
      renderMeet(role);
      meetBoxes[role].querySelector("select").focus();
    });
    parts.push(el("div", { className: "meet-linked" }, disc(place.kind),
      el("span", { className: "meet-text" }, el("strong", { textContent: place.name }),
        el("span", { className: "num", textContent: [place.address, coords(place)].filter(Boolean).join(" · ") })),
      change));
    if (changing[role]) parts.push(select());
  } else {
    const input = el("input", { id: `plan-${role}`, value: text(plan[role]), autocomplete: "off" });
    input.setAttribute("aria-labelledby", label.id);
    input.addEventListener("input", () => { plan[role] = input.value; save(); renderSheet(); });
    parts.push(input);
    if (places.length) parts.push(select());
    else if (hasMap) parts.push(el("a", { className: "plan-link meet-pick", href: "map.html", textContent: t(lang, "spPickMap") }));
  }
  meetBoxes[role].replaceChildren(...parts);
}
renderMeet("near");
renderMeet("far");

// ---------- The places ----------

const addPlace = () => el("a", { className: "add-place", href: "map.html" }, dot("plus"), t(lang, "spAddOnMap"));
$("places-open").hidden = !hasMap;
$("plan-places").replaceChildren(
  el("ul", { className: "inset-list plan-places-list" },
    ...(places.length ? places.map((p) => el("li", {}, el("a", { className: "il-row place-row", href: `map.html?place=${encodeURIComponent(p.id)}` },
      disc(p.kind),
      el("span", { className: "il-body" },
        el("span", { className: "il-text" }, el("strong", { textContent: p.name }),
          el("span", { textContent: [kindLabel(lang, p.kind), p.address].filter(Boolean).join(" · ") })),
        icon("chevron-right", "il-chevron"))))) : [
      el("li", { className: "places-empty" }, el("strong", { textContent: t(lang, "spNone") }), el("p", { textContent: t(lang, "spNoneBody") }))]),
    ...(hasMap ? [el("li", {}, addPlace())] : [])),
  ...(places.length ? [el("p", { className: "plan-note", textContent: t(lang, "spFootnote") })] : []));

function contactRow(contact) {
  const name = el("input", { value: text(contact.name), placeholder: t(lang, "planName"), autocomplete: "off" });
  const phone = el("input", { value: text(contact.phone), placeholder: t(lang, "planPhone"), type: "tel", autocomplete: "off" });
  name.setAttribute("aria-label", t(lang, "planName"));
  phone.setAttribute("aria-label", t(lang, "planPhone"));
  const remove = el("button", { type: "button", className: "dot-btn remove" }, dot("minus"));
  remove.setAttribute("aria-label", t(lang, "planRemove"));
  const row = el("li", { className: "contact" }, remove, el("span", { className: "c-fields" }, name, phone));
  name.addEventListener("input", () => { contact.name = name.value; save(); renderSheet(); });
  phone.addEventListener("input", () => { contact.phone = phone.value; save(); renderSheet(); });
  remove.addEventListener("click", () => {
    plan.contacts.splice(plan.contacts.indexOf(contact), 1);
    row.remove();
    save();
    renderSheet();
  });
  return row;
}

const addRow = el("li", { className: "add-row" });
const addButton = el("button", { type: "button", className: "add-contact" }, dot("plus"), t(lang, "planAddContact"));
addRow.append(addButton);
function addContact(focus) {
  const contact = { name: "", phone: "" };
  plan.contacts.push(contact);
  const row = contactRow(contact);
  addRow.before(row);
  if (focus) row.querySelector("input").focus();
}
contactList.replaceChildren(...plan.contacts.map(contactRow), addRow);
// One empty row to start from; it is saved once something is typed.
if (!plan.contacts.length) addContact(false);
addButton.addEventListener("click", () => addContact(true));

// ---------- Printing ----------

const print = () => {
  // The Android app's WebView ignores window.print(); its bridge prints instead.
  if (window.VaruAndroid?.print) window.VaruAndroid.print(); else window.print();
};
for (const button of document.querySelectorAll("[data-print]")) button.addEventListener("click", print);

renderSheet();

// The radio line comes last: the plan works without it if the guide can't be read.
try {
  const radio = (await guideSource(manifest).guides()).radio;
  radioLine = (radio?.stations ?? []).map((station) => {
    const row = pickedRow(station, stationRows(station, lang));
    return row ? `${station.name} ${mhz(lang, row.mhz)} FM` : "";
  }).filter(Boolean).join(" · ");
  renderSheet();
} catch { /* no radio line */ }
