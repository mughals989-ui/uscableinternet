/* Replaces failed provider-logo images with accessible provider-name text. */
(function () {
  "use strict";
  function replaceWithName(img) {
    if (!img || img.dataset.logoFallbackApplied === "true") return;
    img.dataset.logoFallbackApplied = "true";
    var name = (img.getAttribute("alt") || "Provider").replace(/\s+(official\s+)?logo$/i, "").trim();
    var fallback = document.createElement("span");
    fallback.className = "provider-logo-fallback";
    fallback.setAttribute("role", "img");
    fallback.setAttribute("aria-label", name + " name");
    fallback.textContent = name || "Provider";
    img.replaceWith(fallback);
  }
  document.addEventListener("error", function (event) {
    var img = event.target;
    if (img && img.tagName === "IMG" && (img.classList.contains("provider-logo") || img.classList.contains("streaming-brand-image"))) replaceWithName(img);
  }, true);
  document.querySelectorAll("img.provider-logo, img.streaming-brand-image").forEach(function (img) {
    img.addEventListener("error", function () { replaceWithName(img); }, { once: true });
    if (img.complete && img.naturalWidth === 0) replaceWithName(img);
  });
})();
