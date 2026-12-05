// The Share page: turn sharing on, the address and code for other devices,
// or the "not available" state in a browser and on Android.
import { applyStrings, currentLanguage, loadManifest, loadStatus, pick, t } from "./common.js";
import { initShare } from "./share.js";
import { initShell } from "./shell.js";

const [manifest, status] = await Promise.all([loadManifest(), loadStatus()]);
const lang = currentLanguage(manifest);
applyStrings(lang);
initShell(manifest, lang, status);
document.title = `${t(lang, "navShare")} · ${pick(lang, manifest.name) || "Varu"}`;

const { available } = initShare(document.getElementById("share-host"), status, () => lang, "page");
const lead = document.getElementById("share-lead");
// Where sharing is not available the lead says where it is; the steps would only mislead.
document.body.classList.toggle("na", !available);
const span = (className, key) => Object.assign(document.createElement("span"), { className, textContent: t(lang, key) });
lead.replaceChildren(span("wide", available ? "shareLead" : "shareNaLead"), span("narrow", available ? "shareLeadShort" : "shareNaLeadShort"));
