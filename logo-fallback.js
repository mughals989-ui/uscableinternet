/* Prefer provider-hosted brand icons when a current logo asset fails. */
(function () {
  "use strict";
  var domains = {
    "spectrum":"spectrum.com","xfinity":"xfinity.com","at&t":"att.com","verizon":"verizon.com",
    "t-mobile":"t-mobile.com","tmobile":"t-mobile.com","optimum":"optimum.com","astound broadband":"astound.com",
    "frontier":"frontier.com","quantum fiber":"quantumfiber.com","kinetic":"kinetic.com","earthlink":"earthlink.net",
    "brightspeed":"brightspeed.com","cox":"cox.com","ziply fiber":"ziplyfiber.com","fidium":"fidiumfiber.com",
    "tds":"tdstelecom.com","google fiber":"fiber.google.com","metronet":"metronet.com","mediacom":"mediacomcable.com",
    "wow":"wowway.com","directv":"directv.com","dish":"dish.com","hughesnet":"hughesnet.com","viasat":"viasat.com",
    "starlink":"starlink.com","breezeline":"breezeline.com","windstream":"windstream.com",
    "netflix":"netflix.com","hbo max":"max.com","paramount+":"paramountplus.com","prime video":"primevideo.com",
    "disney+":"disneyplus.com","hulu":"hulu.com","peacock":"peacocktv.com","apple tv":"tv.apple.com",
    "espn":"espn.com","fox one":"fox.com","dazn":"dazn.com","nfl+":"nfl.com",
    "nfl sunday ticket":"tv.youtube.com","nba league pass":"nba.com","mlb.tv":"mlb.com",
    "nhl power play":"espn.com","ufc fight pass":"ufcfightpass.com","youtube tv":"tv.youtube.com",
    "hulu + live tv":"hulu.com","sling tv":"sling.com","fubo":"fubo.tv","directv stream":"directv.com",
    "pluto tv":"pluto.tv","the roku channel":"therokuchannel.roku.com","xumo play":"xumo.com"
  };
  function clean(value) {
    return String(value || "").toLowerCase().replace(/&amp;/g, "&").replace(/[®™]/g, "")
      .replace(/\s+(official\s+)?logo$/i, "").replace(/\s+/g, " ").trim();
  }
  function domainFor(value) {
    var name = clean(value), keys = Object.keys(domains).sort(function (a, b) { return b.length - a.length; });
    for (var i = 0; i < keys.length; i++) if (name === keys[i] || name.indexOf(keys[i]) !== -1) return domains[keys[i]];
    return "";
  }
  function labelFor(img) {
    var alt = img.getAttribute("alt");
    if (alt) return alt;
    var card = img.closest("article, .card, .provider-card");
    var heading = card && card.querySelector("h3");
    return heading ? heading.textContent : "";
  }
  function fallbackText(img) {
    if (!img || img.dataset.logoFallbackApplied === "true") return;
    img.dataset.logoFallbackApplied = "true";
    var name = clean(labelFor(img)) || "Provider", fallback = document.createElement("span");
    fallback.className = "provider-logo-fallback";
    fallback.setAttribute("role", "img");
    fallback.setAttribute("aria-label", name + " logo unavailable");
    fallback.textContent = name;
    img.replaceWith(fallback);
  }
  function useProviderIcon(img) {
    if (!img) return;
    var domain = img.dataset.brandDomain || domainFor(labelFor(img));
    if (!domain || img.dataset.officialIconAttempted === "true") { fallbackText(img); return; }
    img.dataset.officialIconAttempted = "true";
    img.dataset.iconFallbackStep = "1";
    img.classList.add("site-brand-icon");
    img.src = "https://" + domain + "/apple-touch-icon.png";
  }
  document.addEventListener("error", function (event) {
    var img = event.target;
    if (!img || img.tagName !== "IMG" || !(img.classList.contains("provider-logo") || img.classList.contains("streaming-brand-image"))) return;
    var domain = img.dataset.brandDomain || domainFor(labelFor(img));
    if (img.dataset.iconFallbackStep === "1" && domain) {
      img.dataset.iconFallbackStep = "2"; img.src = "https://" + domain + "/favicon.ico"; return;
    }
    if (img.dataset.iconFallbackStep === "2" && domain) {
      img.dataset.iconFallbackStep = "3"; img.src = "https://" + domain + "/favicon.svg"; return;
    }
    if (img.dataset.iconFallbackStep === "3" || img.dataset.officialIconAttempted === "true") fallbackText(img);
    else useProviderIcon(img);
  }, true);
  document.querySelectorAll("img.provider-logo, img.streaming-brand-image").forEach(function (img) {
    img.addEventListener("error", function () { useProviderIcon(img); }, { once: true });
    if (img.complete && img.naturalWidth === 0) useProviderIcon(img);
  });
  document.querySelectorAll(".streaming-brand-label").forEach(function (label) {
    if (label.querySelector("img")) return;
    var name = label.textContent.trim(), domain = domainFor(name);
    if (!domain) return;
    label.classList.add("has-logo");
    var img = document.createElement("img");
    img.className = "streaming-brand-image site-brand-icon";
    img.alt = name + " logo"; img.width = 64; img.height = 48; img.loading = "lazy"; img.decoding = "async";
    img.dataset.brandDomain = domain; img.src = "https://" + domain + "/apple-touch-icon.png";
    label.textContent = ""; label.appendChild(img);
    img.addEventListener("error", function () { useProviderIcon(img); }, { once: true });
  });
  document.querySelectorAll(".tv-providers-section .card, .provider-card").forEach(function (card) {
    if (card.querySelector("img.provider-logo, .provider-logo-fallback")) return;
    var heading = card.querySelector("h3"), domain = heading && domainFor(heading.textContent);
    if (!domain) return;
    var img = document.createElement("img");
    img.className = "provider-logo site-brand-icon"; img.alt = heading.textContent.trim() + " logo";
    img.width = 64; img.height = 48; img.loading = "lazy"; img.decoding = "async"; img.dataset.brandDomain = domain;
    img.src = "https://" + domain + "/apple-touch-icon.png"; card.insertBefore(img, card.firstChild);
    img.addEventListener("error", function () { useProviderIcon(img); }, { once: true });
  });
})();