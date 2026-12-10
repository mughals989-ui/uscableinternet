/* Shared USCableInternet visitor-event tracking.
   GA4 is configured by the region-aware consent bootstrap in each HTML page. */
(function () {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (window.location.hostname !== "uscableinternet.com" && window.location.hostname !== "www.uscableinternet.com") return;
  if (document.documentElement.dataset.uciSharedTracking === "1") return;
  document.documentElement.dataset.uciSharedTracking = "1";

  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== "function") {
    window.gtag = function () { window.dataLayer.push(arguments); };
  }

  var hasJsCommand = window.dataLayer.some(function (entry) {
    return entry && entry[0] === "js";
  });
  if (!hasJsCommand) window.gtag("js", new Date());


  function send(name, params) {
    if (typeof window.gtag !== "function") return;
    try {
      window.gtag("event", name, Object.assign({ page_path: window.location.pathname }, params || {}));
    } catch (error) {}
  }

  var providerDomains = [
    "spectrum.com", "xfinity.com", "att.com", "verizon.com", "t-mobile.com",
    "cox.com", "optimum.com", "frontier.com", "fiber.google.com", "googlefiber.net",
    "wowway.com", "mediacomcable.com", "epb.com", "kinetic.com", "windstream.com",
    "dobson.net", "oecfiber.com", "metronet.com", "sparklight.com", "breezeline.com",
    "astound.com", "fidiumfiber.com", "ziplyfiber.com", "altafiber.com", "sonic.com",
    "tdstelecom.com", "consolidated.com", "quantumfiber.com", "centurylink.com",
    "earthlink.net", "cspire.com", "bluepeak.com", "rittercommunications.com",
    "hughesnet.com", "starlink.com", "viasat.com", "directv.com", "dish.com",
    "youtube.com", "sling.com", "fubo.tv", "hulu.com", "philo.com",
    "netflix.com", "max.com", "hbomax.com", "primevideo.com", "disneyplus.com", "tv.apple.com",
    "frndlytv.com", "peacocktv.com", "paramountplus.com",
    "espn.com", "fox.com", "dazn.com", "nfl.com", "nba.com", "mlb.com",
    "ufcfightpass.com", "pluto.tv", "roku.com", "xumo.com"
  ];

  document.addEventListener("click", function (event) {
    var link = event.target && event.target.closest ? event.target.closest("a") : null;
    if (!link) return;
    var href = link.getAttribute("href") || "";
    var linkText = String(link.textContent || "").trim().slice(0, 80);
    var crmType = "";
    var isProvider = false;

    if (/^tel:/i.test(href)) {
      send("phone_click", { link_text: "phone link" });
      crmType = "phone_click";
    } else if (/^mailto:/i.test(href)) {
      send("email_click", {
        email_domain: (href.split("@")[1] || "").split(/[?#]/)[0].toLowerCase(),
        link_text: "email link"
      });
      crmType = "email_click";
    } else {
      if (/^\/check-address(?:[?#]|$)/i.test(href)) {
        send("address_checker_click", { link_text: linkText });
        crmType = "address_checker_click";
      }

      var providerUrl = null;
      try { providerUrl = new URL(link.href, window.location.href); } catch (error) {}
      var host = providerUrl ? providerUrl.hostname.toLowerCase() : "";
      isProvider = !!host && providerDomains.some(function (domain) {
        return host === domain || host.endsWith("." + domain);
      });
      if (isProvider) {
        send("provider_click", {
          provider_domain: host,
          link_text: linkText,
          link_url: providerUrl.origin + providerUrl.pathname
        });
        crmType = "provider_click";
      }
    }

    // Share this delegated listener with the CRM beacon instead of parsing every
    // click a second time in a separate document-level listener.
    if (crmType && typeof window.uciCrmEvent === "function") {
      window.uciCrmEvent(crmType);
    }
  });

  var addressStartSent = false;
  document.addEventListener("focusin", function (event) {
    var field = event.target;
    if (addressStartSent || !field) return;
    if (field.id !== "a-query" && field.id !== "home-q") return;
    addressStartSent = true;
    send("address_check_start", {
      form_id: field.id,
      page_path: window.location.pathname
    });
  });

  // Keep full addresses out of query strings, browser history, server logs and GA4 page URLs.
  // The checker page consumes this one-tab value and clears it before submitting the lookup.
  document.addEventListener("submit", function (event) {
    var form = event.target;
    if (!form || form.id !== "home-zip-form") return;
    event.preventDefault();
    var field = form.querySelector("#home-q");
    var value = field ? String(field.value || "").trim() : "";
    if (!value) return;
    var zip = /^\d{5}(?:-\d{4})?$/.test(value);
    send("address_check_home_submit", {
      lookup_type: zip ? "zip_code" : "full_address",
      form_id: form.id
    });
    if (typeof window.uciCrmEvent === "function") window.uciCrmEvent("address_check_home_submit");
    try {
      sessionStorage.setItem("uci_pending_address_lookup", value);
      window.location.assign("/check-address");
    } catch (error) {
      var status = document.getElementById("home-address-status");
      if (status) {
        status.hidden = false;
        status.textContent = "Your browser blocked temporary storage. Open Check Address and re-enter your ZIP code or address.";
      }
    }
  });

  // First-party CRM visitor beacon. Starts only when analytics consent is granted.
  function startCrmBeacon() {
    if (window.uciAnalyticsGranted !== true || window.uciCrmBeaconStarted) return;
    window.uciCrmBeaconStarted = true;
    try {
      var crmSession = sessionStorage.getItem("uci_crm_session");
      if (!crmSession) {
        crmSession = (window.crypto && window.crypto.randomUUID)
          ? window.crypto.randomUUID()
          : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
              var r = Math.random() * 16 | 0;
              return (c === "x" ? r : (r & 3 | 8)).toString(16);
            });
        sessionStorage.setItem("uci_crm_session", crmSession);
      }
      function crmBeacon(type) {
        if (window.uciAnalyticsGranted !== true) return;
        var payload = JSON.stringify({ session_id: crmSession, event_type: type, page_path: window.location.pathname.slice(0, 180) });
        fetch("https://collect.uscableinternet.com/event", {
          method: "POST",
          mode: "cors",
          credentials: "omit",
          keepalive: true,
          headers: { "content-type": "text/plain;charset=UTF-8" },
          body: payload
        }).catch(function () {});
      }
      window.uciCrmEvent = function (type) {
        var allowed = [
          "address_check_home_submit", "address_check_submit", "address_check_results", "address_check_error",
          "provider_click", "phone_click", "email_click", "address_checker_click"
        ];
        if (allowed.indexOf(type) !== -1) crmBeacon(type);
      };
      crmBeacon("page_view");
      window.setInterval(function () { crmBeacon("heartbeat"); }, 60000);
      document.addEventListener("visibilitychange", function () { if (!document.hidden) crmBeacon("heartbeat"); });

    } catch (error) {}
  }
  startCrmBeacon();
  window.addEventListener("uci:analytics-consent-changed", startCrmBeacon);

})();
