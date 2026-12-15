/* Use distinct brand marks for streaming services; never substitute generic favicons. */
(function () {
  "use strict";
  var streamingIcons = {
    "netflix":"netflix","hbo max":"hbo","paramount+":"paramountplus","prime video":"primevideo",
    "disney+":"disneyplus","hulu":"hulu","peacock":"peacock","apple tv":"appletv",
    "espn":"espn","fox one":"fox","dazn":"dazn","nfl+":"nfl",
    "nfl sunday ticket":"nfl","nba league pass":"nba","mlb.tv":"mlb",
    "nhl power play":"nhl","ufc fight pass":"ufc","youtube tv":"youtubetv",
    "sling tv":"sling","fubo":"fubo","pluto tv":"pluto",
    "the roku channel":"roku","xumo play":"xumo"
  };
  function normalized(value) {
    return String(value || "").replace(/&amp;/g, "&").replace(/[®™]/g, "")
      .replace(/\s+/g, " ").trim().toLowerCase();
  }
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
  function addStreamingMark(label) {
    if (label.dataset.brandMarkChecked === "true") return;
    label.dataset.brandMarkChecked = "true";
    var name = normalized(label.textContent), slug = streamingIcons[name];
    if (!slug) return;
    var img = document.createElement("img");
    img.className = "streaming-brand-image streaming-brand-mark";
    img.alt = ""; img.setAttribute("aria-hidden", "true");
    img.width = 42; img.height = 42; img.loading = "lazy"; img.decoding = "async";
    img.src = "https://cdn.simpleicons.org/" + slug;
    img.addEventListener("error", function () { img.remove(); }, { once: true });
    label.classList.add("has-logo");
    label.insertBefore(img, label.firstChild);
  }
  document.addEventListener("error", function (event) {
    var img = event.target;
    if (!img || img.tagName !== "IMG") return;
    if (img.classList.contains("provider-logo")) fallbackText(img);
    if (img.classList.contains("streaming-brand-image")) {\n      var parent = img.parentElement;\n      if (parent && parent.classList.contains("streaming-brand-label") && !parent.textContent.trim()) {\n        var fallbackName = (img.alt || "").replace(/\\s+(official\\s+)?logo$/i, "").trim();\n        if (fallbackName) parent.appendChild(document.createTextNode(fallbackName));\n      }\n      img.remove();\n    }
  }, true);
  document.querySelectorAll("img.provider-logo").forEach(function (img) {
    if (img.complete && img.naturalWidth === 0) fallbackText(img);
  });
  document.querySelectorAll(".streaming-brand-label").forEach(addStreamingMark);
  document.querySelectorAll(".streaming-brand-label.has-logo").forEach(function (label) {
    if (!label.textContent.trim()) {
      var card = label.closest(".streaming-service-card");
      var heading = card && card.querySelector("h3");
      if (heading) label.appendChild(document.createTextNode(heading.textContent.trim().split(" plans")[0]));
    }
  });
})();
