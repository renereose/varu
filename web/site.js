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
  },
  et: {
    language: "Keel", menu: "Menüü", skip: "Liigu sisu juurde",
    navInside: "Mis on sees", navCountries: "Riigid", navDownload: "Laadi alla", navOnline: "Proovi veebis", navGitHub: "GitHub",
    privacy: "Varu ei jälgi sind ning selles pole reklaami ega kontosid. Rakendus ei saada kuhugi midagi. See veebileht loendab külastusi Cloudflare Web Analyticsiga, ilma küpsiste ja isikuandmeteta, ning jätab sinu seadmesse meelde ainult keele ja välimuse.",
    legal: "Varu on vaba ja avatud lähtekoodiga sõltumatu projekt, mis ei ole seotud ühegi valitsuse ega päästeteenistusega. Kaardiandmed © OpenStreetMapi kaastöölised · Protomaps. Juhised: kriis.ee ja riiklikud hädaabiasutused. Fotod: Masood Aslami, Linus Belanger ja SanDisk, Unsplash. Eluohtlikus hädaolukorras helista",
    latest: "Viimane versioon {v} · ", appearance: "Välimus", themeSystem: "Süsteemi oma", themeLight: "Hele", themeDark: "Tume",
  },
  lv: {
    language: "Valoda", menu: "Izvēlne", skip: "Pāriet uz saturu",
    navInside: "Kas ir iekšā", navCountries: "Valstis", navDownload: "Lejupielādēt", navOnline: "Izmēģināt tiešsaistē", navGitHub: "GitHub",
    privacy: "Varu jūs neseko, tajā nav reklāmu un kontu. Lietotne neko nekur nesūta. Šī vietne skaita apmeklējumus ar Cloudflare Web Analytics, bez sīkdatnēm un personas datiem, un šajā ierīcē saglabā tikai jūsu valodu un izskatu.",
    legal: "Varu ir bezmaksas projekts ar atvērtu pirmkodu, neatkarīgs un nesaistīts ne ar vienu valdību vai glābšanas dienestu. Kartes dati © OpenStreetMap contributors · Protomaps. Norādījumi: kriis.ee un valstu ārkārtas situāciju iestādes. Foto: Masood Aslami, Linus Belanger un SanDisk, Unsplash. Dzīvībai bīstamā situācijā zvaniet",
    latest: "Jaunākā versija {v} · ", appearance: "Izskats", themeSystem: "Kā sistēmā", themeLight: "Gaišs", themeDark: "Tumšs",
  },
  lt: {
    language: "Kalba", menu: "Meniu", skip: "Pereiti prie turinio",
    navInside: "Kas viduje", navCountries: "Šalys", navDownload: "Atsisiųsti", navOnline: "Išbandyti internete", navGitHub: "GitHub",
    privacy: "Varu jūsų nestebi, neturi reklamos ir paskyrų. Programėlė niekur nieko nesiunčia. Ši svetainė skaičiuoja apsilankymus su Cloudflare Web Analytics, be slapukų ir asmens duomenų, o šiame įrenginyje išsaugo tik jūsų kalbą ir išvaizdą.",
    legal: "Varu yra nemokamas atviro kodo nepriklausomas projektas, nesusijęs su jokia vyriausybe ar gelbėjimo tarnyba. Žemėlapio duomenys © OpenStreetMap contributors · Protomaps. Nurodymai: kriis.ee ir šalių ekstremaliųjų situacijų institucijos. Nuotraukos: Masood Aslami, Linus Belanger ir SanDisk, Unsplash. Pavojaus gyvybei atveju skambinkite",
    latest: "Naujausia versija {v} · ", appearance: "Išvaizda", themeSystem: "Kaip sistemoje", themeLight: "Šviesi", themeDark: "Tamsi",
  },
  fi: {
    language: "Kieli", menu: "Valikko", skip: "Siirry sisältöön",
    navInside: "Mitä sisältää", navCountries: "Maat", navDownload: "Lataa", navOnline: "Kokeile verkossa", navGitHub: "GitHub",
    privacy: "Varu ei seuraa sinua, eikä siinä ole mainoksia tai tilejä. Sovellus ei lähetä mitään minnekään. Tämä sivusto laskee käyntejä Cloudflare Web Analyticsilla, ilman evästeitä ja henkilötietoja, ja muistaa tällä laitteella vain kielesi ja ulkoasusi.",
    legal: "Varu on ilmainen ja avoimen lähdekoodin riippumaton hanke, joka ei liity mihinkään hallitukseen tai pelastuslaitokseen. Karttatiedot © OpenStreetMap contributors · Protomaps. Ohjeet: kriis.ee ja kansalliset hätäviranomaiset. Kuvat: Masood Aslami, Linus Belanger ja SanDisk, Unsplash. Hengenvaarallisessa hätätilanteessa soita",
    latest: "Uusin versio {v} · ", appearance: "Ulkoasu", themeSystem: "Järjestelmän", themeLight: "Vaalea", themeDark: "Tumma",
  },
};
const LANG_NAMES = { en: "English", et: "Eesti", lv: "Latviešu", lt: "Lietuvių", fi: "Suomi" };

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

  return {
    get lang() { return lang; },
    pref, setPref, spoken, isDark, home,
    onLang: (fn) => listeners.push(fn),
  };
})();
