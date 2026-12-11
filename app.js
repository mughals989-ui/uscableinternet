/* Lightweight page-aware loader for USCableInternet interactive features. */
(function () {
  function load(src) {
    var script = document.createElement("script");
    script.src = src;
    script.async = true;
    document.head.appendChild(script);
  }

  // Load the address lookup engine only on the actual address-checker page.
  if (document.getElementById("af")) load("/address-checker.js?v=1");

  // The speed-test engine is needed only where its control is present.
  if (document.getElementById("sb")) load("/speed-test.js?v=1");

  // Provider logos and comparison filters are used by state/city/provider pages.
  if (document.querySelector(".names span, .chips[data-target], .provider-card h3, article.card h3, table tbody tr td:first-child")) {
    load("/provider-ui.js?v=1");
  }
})();
