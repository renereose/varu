// Runs before the page draws, so it opens in the theme chosen on this device
// (light or dark; anything else follows the device). Same keys as pref() in
// common.js.
(function () {
  var root = document.documentElement;
  function pref(name) {
    var value = (document.cookie.match(new RegExp("(?:^|; )varu_" + name + "=([^;]*)")) || [])[1];
    if (value === undefined) {
      try { value = localStorage.getItem("varu." + name); } catch (e) { /* private mode */ }
    }
    return value;
  }
  var theme = pref("theme");
  if (theme === "light" || theme === "dark") root.dataset.theme = theme;

  // The pages are written in English and translated by applyStrings() once
  // the manifest is in. Another language keeps the text hidden until then,
  // so the English never flashes; a page that never gets there shows after 2 s.
  var lang = (pref("lang") || navigator.language || "en").slice(0, 2).toLowerCase();
  if (lang !== "en") {
    var style = document.createElement("style");
    style.textContent = "html[data-wait] body { visibility: hidden; }";
    document.head.appendChild(style);
    root.setAttribute("data-wait", "");
    setTimeout(function () { root.removeAttribute("data-wait"); }, 2000);
  }
})();
