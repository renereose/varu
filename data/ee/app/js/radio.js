// The radio page: the frequencies the state uses to reach people when power
// or phones are down (guides.json, "radio"). Each station's transmitters are
// listed; the one picked for a station is shown large and goes on the printed
// plan (plan.html).

import { pick, t } from "./common.js";
import {
  $, countrySwitch, el, guideSource, mhz, pickedRow, savePick, showLoadError, sourceLinks, startPage, stationRows,
} from "./guide-data.js";
import { icon } from "./icons.js";

const { manifest, lang } = await startPage("readyRadio", "guideTitle");
const source = guideSource(manifest);

// On a phone a long list shows this many rows first.
const SHORT_LIST = 9;

let stations = [];
let rowsOf = [];

function renderHero() {
  $("radio-hero").replaceChildren(...stations.map((station, i) => {
    const row = pickedRow(station, rowsOf[i]);
    const label = [station.name, pick(lang, station.lang)].filter(Boolean).join(" · ");
    return el("div", { className: `radio-tile${i === 0 ? " is-lead" : ""}` },
      el("p", { className: "rt-label", textContent: label }),
      el("p", { className: "rt-freq" }, el("span", { className: "num", textContent: mhz(lang, row.mhz) }),
        el("span", { className: "rt-unit", textContent: "FM" })),
      el("p", { className: "rt-place", textContent: [row.place, row.area].filter(Boolean).join(", ") }));
  }));
}

function stationBlock(station, i) {
  const rows = rowsOf[i];
  const list = el("ul", { className: "r-list" });
  const buttons = rows.map((row, n) => {
    const button = el("button", { type: "button", className: `r-row${n >= SHORT_LIST ? " extra" : ""}` },
      ...(row.area ? [el("span", { className: "r-area", textContent: row.area })] : []),
      el("span", { className: "r-place", textContent: row.place }),
      el("span", { className: "r-mhz num", textContent: mhz(lang, row.mhz) }));
    button.addEventListener("click", () => {
      savePick(station, row);
      mark();
      renderHero();
    });
    list.append(el("li", {}, button));
    return button;
  });
  const mark = () => {
    const picked = pickedRow(station, rows);
    rows.forEach((row, n) => buttons[n].setAttribute("aria-pressed", String(row === picked)));
  };
  mark();

  const showAll = el("button", { type: "button", className: "r-more", textContent: t(lang, "radioShowAll").replace("{n}", rows.length) });
  showAll.hidden = rows.length <= SHORT_LIST;
  showAll.addEventListener("click", () => {
    list.classList.add("expanded");
    showAll.hidden = true;
  });
  const asOf = new Date(`${station.as_of}-01T12:00`).toLocaleDateString(lang, { year: "numeric", month: "long" });
  const sub = i === 0 ? t(lang, "radioPickSub") : pick(lang, station.lang);
  return el("section", { className: "radio-station" },
    el("h2", {}, el("span", { className: "wide", textContent: station.name }),
      el("span", { className: "narrow", textContent: t(lang, "radioTransmitters").replace("{name}", station.name) })),
    el("p", { className: "station-sub wide", textContent: sub }),
    list, showAll,
    el("p", { className: "as-of", textContent: t(lang, "radioAsOf").replace("{source}", station.source ?? station.name).replace("{date}", asOf) }));
}

const printCard = () => el("a", { className: "print-card", href: "plan.html" },
  icon("printer", "pc-icon"),
  el("strong", {}, t(lang, "radioPrintedTitle"), icon("chevron-right", "pc-chev")),
  el("span", { textContent: t(lang, "radioPrintedText") }));

function render(guides) {
  const radio = guides.radio;
  const ready = Boolean(radio?.stations?.length);
  $("radio-content").hidden = !ready;
  $("radio-none").hidden = ready;
  $("radio-intro").textContent = ready ? (radio[lang] ?? radio.en ?? {}).intro ?? "" : "";
  if (!ready) return;
  stations = radio.stations;
  rowsOf = stations.map((station) => stationRows(station, lang));
  renderHero();
  const blocks = stations.map(stationBlock);
  $("radio-stations").replaceChildren(
    el("div", { className: "rs-main" }, blocks[0]),
    el("div", { className: "rs-side" }, ...blocks.slice(1), printCard()));
  $("radio-sources").replaceChildren(...sourceLinks(radio.sources));
}

async function load() {
  const wanted = source.region;
  let guides;
  try {
    guides = await source.guides(wanted);
  } catch {
    if (wanted !== source.region) return;
    $("radio-content").hidden = true;
    $("radio-none").hidden = true;
    showLoadError($("radio-error"), lang, load);
    return;
  }
  if (wanted !== source.region) return; // another country was chosen meanwhile
  $("radio-error").hidden = true;
  render(guides);
}

countrySwitch($("country-switch"), lang, source, load);
await load();
