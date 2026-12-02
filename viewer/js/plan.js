// My plan: the family's contacts, meeting places and notes, typed beside the
// printable sheet that fills in as they type (what you see is what prints).
// The plan lives in this browser's localStorage under "varu.plan" and nowhere
// else; the sheet also carries the radio transmitters picked on radio.html.

import { store, t } from "./common.js";
import { $, el, guideSource, mhz, pickedRow, readJson, startPage, stationRows } from "./guide-data.js";
import { icon } from "./icons.js";

const PLAN_KEY = "varu.plan";

const { manifest, lang } = await startPage("navMyPlan");

const rawPlan = readJson(PLAN_KEY, {});
const plan = rawPlan && typeof rawPlan === "object" && !Array.isArray(rawPlan) ? rawPlan : {};
plan.contacts = Array.isArray(plan.contacts)
  ? plan.contacts.filter((c) => c && typeof c === "object" && !Array.isArray(c)) : [];
const save = () => store(PLAN_KEY, JSON.stringify(plan));
const text = (value) => (typeof value === "string" ? value : "");

// ---------- The sheet ----------

// "Vikerraadio 104.1 FM · Raadio 4 94.5 FM": the transmitter picked for each station.
let radioLine = "";
const sheet = $("plan-sheet");

// An empty field is a ruled line, so the printout can be filled in by hand.
const field = (key, label) => el("section", { className: "sh-block" },
  el("h3", { textContent: label }),
  el("p", { className: `sh-text${text(plan[key]).trim() ? "" : " blank"}`, textContent: text(plan[key]) }));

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
    field("near", t(lang, "planMeetNear")),
    field("far", t(lang, "planMeetFar")),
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
