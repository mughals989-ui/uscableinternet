/* Use distinct brand marks for streaming services; never substitute generic favicons. */
(function () {
  "use strict";
  function labelFor(img) {
    var alt = img.getAttribute("alt");
    if (alt) return alt.replace(/\s+(official\s+)?logo$/i, "").trim();
    var card = img.closest("article, .card, .provider-card");
    var heading = card && card.querySelector("h3");
    return heading ? heading.textContent.trim() : "Provider";
  }
  function fallbackText(img) {
    if (!img || img.dataset.logoFallbackApplied === "true") return;
    img.dataset.logoFallbackApplied = "true";
    var name = labelFor(img), fallback = document.createElement("span");
    fallback.className = "provider-logo-fallback";
    fallback.setAttribute("role", "img");
    fallback.setAttribute("aria-label", name + " logo unavailable");
    fallback.textContent = name;
    img.replaceWith(fallback);
  }
  document.addEventListener("error", function (event) {
    var img = event.target;
    if (!img || img.tagName !== "IMG") return;
    if (img.classList.contains("provider-logo")) fallbackText(img);
    if (img.classList.contains("streaming-brand-image")) {
      var parent = img.parentElement;
      if (parent && parent.classList.contains("streaming-brand-label") && !parent.textContent.trim()) {
        var fallbackName = (img.alt || "").replace(/\s+(official\s+)?logo$/i, "").trim();
        if (fallbackName) parent.appendChild(document.createTextNode(fallbackName));
      }
      img.remove();
    }
  }, true);
  document.querySelectorAll("img.provider-logo").forEach(function (img) {
    if (img.complete && img.naturalWidth === 0) fallbackText(img);
  });
  document.querySelectorAll(".streaming-brand-label.has-logo").forEach(function (label) {
    if (!label.textContent.trim()) {
      var card = label.closest(".streaming-service-card");
      var heading = card && card.querySelector("h3");
      if (heading) label.appendChild(document.createTextNode(heading.textContent.trim().split(" plans")[0]));
    }
  });
})();
