// What the website and the web installer share: the language (chosen here or
// in the app, else the browser's, else English), the appearance, the global
// navigation and the footer. Pages read VaruSite.lang and ask to be told when
// it changes.
"use strict";

// iOS Safari shows :active only when the page listens for a touch.
document.addEventListener("touchstart", () => {}, { passive: true });

const SITE_STRINGS = {
  en: {
    language: "Language", menu: "Menu", skip: "Skip to the content",
    navInside: "What’s inside", navCountries: "Countries", navDownload: "Download", navOnline: "Try it online", navGitHub: "GitHub",
    privacy: "Varu doesn’t track you and has no ads or accounts. The app sends nothing anywhere. This website counts visits with Cloudflare Web Analytics, without cookies or personal data, and keeps only your language and appearance on this device.",
    legal: "Varu is free and open source, an independent project not connected to any government or rescue service. Map data © OpenStreetMap contributors · Protomaps. Guidance from kriis.ee and national emergency authorities. Photos: Masood Aslami, Linus Belanger and SanDisk on Unsplash. In a life-threatening emergency, call",
    latest: "Latest release {v} · ", appearance: "Appearance", themeSystem: "System", themeLight: "Light", themeDark: "Dark",
    inappTitle: "This page is open inside {app}’s browser.", inappIos: "Installing Varu needs Safari.", inappAndroid: "Installing Varu needs Chrome or your phone’s browser.", inappOther: "Installing Varu needs your phone’s own browser.",
    openSafari: "Open in Safari", openChrome: "Open in Chrome", copyLink: "Copy link", copied: "Copied",
    stepsIos: "Tap ⋯ at the top right, then “Open in external browser” or “Open in Safari”.", stepsAndroid: "Tap ⋮ at the top right, then “Open in Chrome” or “Open in browser”.", stepsOther: "Tap the menu ⋯ or ⋮, then open the page in your browser.", linkLabel: "Link to paste into your browser",
  },
  et: {
    language: "Keel", menu: "Menüü", skip: "Liigu sisu juurde",
    navInside: "Mis on sees", navCountries: "Riigid", navDownload: "Laadi alla", navOnline: "Proovi veebis", navGitHub: "GitHub",
    privacy: "Varu ei jälgi sind ning selles pole reklaami ega kontosid. Rakendus ei saada kuhugi midagi. See veebileht loendab külastusi Cloudflare Web Analyticsiga, ilma küpsiste ja isikuandmeteta, ning jätab sinu seadmesse meelde ainult keele ja välimuse.",
    legal: "Varu on vaba ja avatud lähtekoodiga sõltumatu projekt, mis ei ole seotud ühegi valitsuse ega päästeteenistusega. Kaardiandmed © OpenStreetMapi kaastöölised · Protomaps. Juhised: kriis.ee ja riiklikud hädaabiasutused. Fotod: Masood Aslami, Linus Belanger ja SanDisk, Unsplash. Eluohtlikus hädaolukorras helista",
    latest: "Viimane versioon {v} · ", appearance: "Välimus", themeSystem: "Süsteemi oma", themeLight: "Hele", themeDark: "Tume",
    inappTitle: "See leht on avatud rakenduse {app} brauseris.", inappIos: "Varu paigaldamiseks on vaja Safarit.", inappAndroid: "Varu paigaldamiseks on vaja Chrome’i või telefoni enda brauserit.", inappOther: "Varu paigaldamiseks on vaja telefoni enda brauserit.",
    openSafari: "Ava Safaris", openChrome: "Ava Chrome’is", copyLink: "Kopeeri link", copied: "Kopeeritud",
    stepsIos: "Puuduta paremal üleval ⋯ ja vali „Ava välises brauseris“ või „Ava Safaris“.", stepsAndroid: "Puuduta paremal üleval ⋮ ja vali „Ava Chrome’is“ või „Ava brauseris“.", stepsOther: "Puuduta menüüd ⋯ või ⋮ ja ava leht brauseris.", linkLabel: "Link brauserisse kleepimiseks",
  },
  lv: {
    language: "Valoda", menu: "Izvēlne", skip: "Pāriet uz saturu",
    navInside: "Kas ir iekšā", navCountries: "Valstis", navDownload: "Lejupielādēt", navOnline: "Izmēģināt tiešsaistē", navGitHub: "GitHub",
    privacy: "Varu jūs neseko, tajā nav reklāmu un kontu. Lietotne neko nekur nesūta. Šī vietne skaita apmeklējumus ar Cloudflare Web Analytics, bez sīkdatnēm un personas datiem, un šajā ierīcē saglabā tikai jūsu valodu un izskatu.",
    legal: "Varu ir bezmaksas projekts ar atvērtu pirmkodu, neatkarīgs un nesaistīts ne ar vienu valdību vai glābšanas dienestu. Kartes dati © OpenStreetMap contributors · Protomaps. Norādījumi: kriis.ee un valstu ārkārtas situāciju iestādes. Foto: Masood Aslami, Linus Belanger un SanDisk, Unsplash. Dzīvībai bīstamā situācijā zvaniet",
    latest: "Jaunākā versija {v} · ", appearance: "Izskats", themeSystem: "Kā sistēmā", themeLight: "Gaišs", themeDark: "Tumšs",
    inappTitle: "Šī lapa ir atvērta lietotnes {app} pārlūkā.", inappIos: "Varu instalēšanai ir vajadzīgs Safari.", inappAndroid: "Varu instalēšanai ir vajadzīgs Chrome vai tālruņa pārlūks.", inappOther: "Varu instalēšanai ir vajadzīgs tālruņa pārlūks.",
    openSafari: "Atvērt Safari", openChrome: "Atvērt Chrome", copyLink: "Kopēt saiti", copied: "Nokopēts",
    stepsIos: "Pieskarieties ⋯ augšējā labajā stūrī un izvēlieties “Open in external browser” vai “Open in Safari”.", stepsAndroid: "Pieskarieties ⋮ augšējā labajā stūrī un izvēlieties “Open in Chrome” vai “Open in browser”.", stepsOther: "Pieskarieties izvēlnei ⋯ vai ⋮ un atveriet lapu pārlūkā.", linkLabel: "Saite ielīmēšanai pārlūkā",
  },
  lt: {
    language: "Kalba", menu: "Meniu", skip: "Pereiti prie turinio",
    navInside: "Kas viduje", navCountries: "Šalys", navDownload: "Atsisiųsti", navOnline: "Išbandyti internete", navGitHub: "GitHub",
    privacy: "Varu jūsų nestebi, neturi reklamos ir paskyrų. Programėlė niekur nieko nesiunčia. Ši svetainė skaičiuoja apsilankymus su Cloudflare Web Analytics, be slapukų ir asmens duomenų, o šiame įrenginyje išsaugo tik jūsų kalbą ir išvaizdą.",
    legal: "Varu yra nemokamas atviro kodo nepriklausomas projektas, nesusijęs su jokia vyriausybe ar gelbėjimo tarnyba. Žemėlapio duomenys © OpenStreetMap contributors · Protomaps. Nurodymai: kriis.ee ir šalių ekstremaliųjų situacijų institucijos. Nuotraukos: Masood Aslami, Linus Belanger ir SanDisk, Unsplash. Pavojaus gyvybei atveju skambinkite",
    latest: "Naujausia versija {v} · ", appearance: "Išvaizda", themeSystem: "Kaip sistemoje", themeLight: "Šviesi", themeDark: "Tamsi",
    inappTitle: "Šis puslapis atidarytas programėlės {app} naršyklėje.", inappIos: "Norint įdiegti Varu, reikia Safari.", inappAndroid: "Norint įdiegti Varu, reikia Chrome arba telefono naršyklės.", inappOther: "Norint įdiegti Varu, reikia telefono naršyklės.",
    openSafari: "Atidaryti Safari", openChrome: "Atidaryti Chrome", copyLink: "Kopijuoti nuorodą", copied: "Nukopijuota",
    stepsIos: "Viršuje dešinėje bakstelėkite ⋯ ir pasirinkite „Open in external browser“ arba „Open in Safari“.", stepsAndroid: "Viršuje dešinėje bakstelėkite ⋮ ir pasirinkite „Open in Chrome“ arba „Open in browser“.", stepsOther: "Bakstelėkite meniu ⋯ arba ⋮ ir atidarykite puslapį naršyklėje.", linkLabel: "Nuoroda įklijuoti naršyklėje",
  },
  fi: {
    language: "Kieli", menu: "Valikko", skip: "Siirry sisältöön",
    navInside: "Mitä sisältää", navCountries: "Maat", navDownload: "Lataa", navOnline: "Kokeile verkossa", navGitHub: "GitHub",
    privacy: "Varu ei seuraa sinua, eikä siinä ole mainoksia tai tilejä. Sovellus ei lähetä mitään minnekään. Tämä sivusto laskee käyntejä Cloudflare Web Analyticsilla, ilman evästeitä ja henkilötietoja, ja muistaa tällä laitteella vain kielesi ja ulkoasusi.",
    legal: "Varu on ilmainen ja avoimen lähdekoodin riippumaton hanke, joka ei liity mihinkään hallitukseen tai pelastuslaitokseen. Karttatiedot © OpenStreetMap contributors · Protomaps. Ohjeet: kriis.ee ja kansalliset hätäviranomaiset. Kuvat: Masood Aslami, Linus Belanger ja SanDisk, Unsplash. Hengenvaarallisessa hätätilanteessa soita",
    latest: "Uusin versio {v} · ", appearance: "Ulkoasu", themeSystem: "Järjestelmän", themeLight: "Vaalea", themeDark: "Tumma",
    inappTitle: "Tämä sivu on avattu sovelluksen {app} selaimessa.", inappIos: "Varun asentaminen vaatii Safarin.", inappAndroid: "Varun asentaminen vaatii Chromen tai puhelimen oman selaimen.", inappOther: "Varun asentaminen vaatii puhelimen oman selaimen.",
    openSafari: "Avaa Safarissa", openChrome: "Avaa Chromessa", copyLink: "Kopioi linkki", copied: "Kopioitu",
    stepsIos: "Napauta oikealla ylhäällä ⋯ ja valitse “Open in external browser” tai “Open in Safari”.", stepsAndroid: "Napauta oikealla ylhäällä ⋮ ja valitse “Open in Chrome” tai “Open in browser”.", stepsOther: "Napauta valikkoa ⋯ tai ⋮ ja avaa sivu selaimessa.", linkLabel: "Linkki selaimeen liitettäväksi",
  },
};
const LANG_NAMES = { en: "English", et: "Eesti", lv: "Latviešu", lt: "Lietuvių", fi: "Suomi" };

// The app whose built-in browser this is (they can't keep files, so Varu can't
// be saved in them), or null. To cover another app, add a line.
const IN_APP = [
  ["Messenger", /MessengerForiOS|MessengerLite|FBAN\/Messenger/i],
  ["Facebook", /FBAN|FBAV|FB_IAB|FBIOS/],
  ["Instagram", /Instagram/i],
  ["LinkedIn", /LinkedInApp/],
  ["TikTok", /musical_ly|BytedanceWebview|TikTok/i],
];
function inAppBrowser(ua = navigator.userAgent) {
  return IN_APP.find(([, re]) => re.test(ua))?.[0] ?? null;
}

const VaruSite = (() => {
  const root = document.documentElement;
  const listeners = [];

  // Settings kept on this device, shared with the app (viewer/js/common.js).
  const pref = (name) => {
    const cookie = document.cookie.match(new RegExp(`(?:^|; )varu_${name}=([^;]*)`));
    if (cookie) return decodeURIComponent(cookie[1]);
    try { return localStorage.getItem(`varu.${name}`); } catch { return null; }
  };
  const setPref = (name, value) => {
    document.cookie = `varu_${name}=${encodeURIComponent(value)}; max-age=315360000; path=/; SameSite=Lax`;
    try { localStorage.setItem(`varu.${name}`, value); } catch { /* private mode */ }
  };
  // A page for one language (/et/, …) says so in data-lang-page and keeps it;
// otherwise the browser's languages: the first of them a page has strings for.
  const spoken = (navigator.languages?.length ? navigator.languages : [navigator.language ?? ""]).map((l) => l.slice(0, 2));
  let lang = [root.dataset.langPage, pref("lang"), ...spoken].find((code) => SITE_STRINGS[code]) ?? "en";
  // A page for one language is visited in that language: the installer and
  // Varu online, which read the saved language, open in it too.
  if (root.dataset.langPage) setPref("lang", lang);
  const s = (key, vars = {}) => SITE_STRINGS[lang][key].replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");

  const $ = (id) => document.getElementById(id);
  // The landing page says where the site's root is (data-root: "" at /, "../" at /et/).
  const landing = root.dataset.root !== undefined;
  const langUrl = (code) => `${root.dataset.root ?? ""}${code === "en" ? "" : `${code}/`}`;
  // The landing page in the current language, for the pages beside it (the
  // installer is in install/): "../" for English, "../et/" and so on.
  const home = (hash = "") => `${root.dataset.root ?? "../"}${lang === "en" ? "" : `${lang}/`}${hash}`;
  const isDark = () => (root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches);

  function draw() {
    root.lang = lang;
    for (const node of document.querySelectorAll("[data-s]")) node.textContent = s(node.dataset.s);
    for (const node of document.querySelectorAll("[data-sl]")) node.setAttribute("aria-label", s(node.dataset.sl));
    if (!landing) for (const node of document.querySelectorAll("[data-home]")) node.href = home(node.dataset.home);
    const select = $("lang-select");
    select.replaceChildren(...Object.keys(LANG_NAMES).map((code) => Object.assign(document.createElement("option"), { value: code, textContent: code.toUpperCase(), selected: code === lang })));
    $("foot-langs").replaceChildren(...Object.entries(LANG_NAMES).map(([code, name]) => {
      // On the website each language has its own page: a real link to it.
      const b = landing ? Object.assign(document.createElement("a"), { href: langUrl(code), textContent: name, lang: code, hreflang: code })
        : Object.assign(document.createElement("button"), { type: "button", textContent: name, lang: code });
      if (landing) {
        if (code === lang) b.setAttribute("aria-current", "page");
        b.addEventListener("click", (e) => { e.preventDefault(); choose(code); });
      } else {
        b.setAttribute("aria-pressed", String(code === lang));
        b.addEventListener("click", () => choose(code));
      }
      return b;
    }));
    const release = root.dataset.release;
    $("foot-release").textContent = release ? s("latest", { v: release }) : "";
    showTheme();
  }
  // The header's menu and the footer's say the same; the header's icon shows it.
  function showTheme() {
    const theme = root.dataset.theme ?? "system";
    for (const id of ["theme-select", "theme-head"]) if ($(id)) $(id).value = theme;
    $("theme-head")?.previousElementSibling.firstElementChild.setAttribute("href", `#i-${{ light: "sun", dark: "moon" }[theme] ?? "contrast"}`);
  }
  function choose(code) {
    setPref("lang", code);
    // The website's landing page: another language is another page. The
    // English one at / (or the one the visitor is on) just changes in place.
    if (landing && code !== (root.dataset.langPage || "en")) {
      location.href = langUrl(code);
      return;
    }
    lang = code;
    draw();
    for (const fn of listeners) fn();
  }
  $("lang-select").addEventListener("change", (e) => choose(e.target.value));
  for (const id of ["theme-select", "theme-head"]) $(id)?.addEventListener("change", (e) => {
    const theme = e.target.value;
    setPref("theme", theme);
    if (theme === "light" || theme === "dark") root.dataset.theme = theme; else delete root.dataset.theme;
    showTheme();
  });
  const menu = $("menu-btn");
  function showMenu(open) {
    menu.setAttribute("aria-expanded", String(open));
    $("gnav-links").classList.toggle("open", open);
    menu.firstElementChild.firstElementChild.setAttribute("href", open ? "#i-x" : "#i-menu");
  }
  menu.addEventListener("click", () => showMenu(menu.getAttribute("aria-expanded") !== "true"));
  $("gnav-links").addEventListener("click", () => showMenu(false));
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || menu.getAttribute("aria-expanded") !== "true") return;
    showMenu(false);
    menu.focus();
  });
  draw();

  // Opened inside another app's browser: say so, with the way out.
  const app = inAppBrowser();
  const system = /Android/.test(navigator.userAgent) ? "android" : /iPhone|iPad|iPod/.test(navigator.userAgent) ? "ios" : "other";
  const inApp = app && document.querySelector("main") ? (() => {
    const box = document.createElement("section");
    box.className = "inapp wrap";
    box.setAttribute("aria-live", "polite");
    box.innerHTML = '<div class="inapp-card"><p class="inapp-title"></p><p class="inapp-text"></p>'
      + '<div class="inapp-actions"><a class="btn btn-primary btn-sm" id="inapp-open" hidden></a>'
      + '<button type="button" class="btn btn-secondary btn-sm" id="inapp-copy"></button></div>'
      + '<div class="inapp-more" id="inapp-more" hidden><p class="inapp-steps"></p><input class="inapp-url" id="inapp-url" readonly></div></div>';
    document.querySelector("main").before(box);
    const q = (sel) => box.querySelector(sel);
    const more = q("#inapp-more"), open = q("#inapp-open"), copy = q("#inapp-copy"), url = q("#inapp-url");
    url.value = location.href;
    if (system === "android") {
      open.href = `intent://${location.host}${location.pathname}${location.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(location.href)};end`;
      open.hidden = false;
    } else if (system === "ios") {
      open.href = `x-safari-https://${location.host}${location.pathname}${location.search}`;
      open.hidden = false;
      // The scheme may be blocked: if the page is still here, show the steps.
      open.addEventListener("click", () => setTimeout(() => { if (document.visibilityState === "visible") more.hidden = false; }, 1500));
    } else more.hidden = false;
    let timer;
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(location.href);
      } catch {
        more.hidden = false;
        url.focus();
        url.select();
        return;
      }
      copy.textContent = s("copied");
      clearTimeout(timer);
      timer = setTimeout(() => { copy.textContent = s("copyLink"); }, 2500);
    });
    const show = () => {
      q(".inapp-title").textContent = s("inappTitle", { app });
      q(".inapp-text").textContent = s({ ios: "inappIos", android: "inappAndroid", other: "inappOther" }[system]);
      open.textContent = s(system === "ios" ? "openSafari" : "openChrome");
      copy.textContent = s("copyLink");
      q(".inapp-steps").textContent = s({ ios: "stepsIos", android: "stepsAndroid", other: "stepsOther" }[system]);
      url.setAttribute("aria-label", s("linkLabel"));
    };
    show();
    listeners.push(show);
    return true;
  })() : false;

  return {
    inApp: inApp ? app : null,
    get lang() { return lang; },
    pref, setPref, spoken, isDark, home,
    onLang: (fn) => listeners.push(fn),
  };
})();
