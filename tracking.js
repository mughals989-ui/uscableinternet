/* Shared USCableInternet visitor-event tracking.
   Use only the confirmed GA4 property measurement ID: G-ZPV8JCZYVZ. */
(function () {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (window.location.hostname !== "uscableinternet.com" && window.location.hostname !== "www.uscableinternet.com") return;
  if (document.documentElement.dataset.uciSharedTracking === "1") return;
  document.documentElement.dataset.uciSharedTracking = "1";

  var consent = window.uciCookieConsent || {analytics:false,advertising:false};
  window["ga-disable-G-ZPV8JCZYVZ"] = !consent.analytics;
  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== "function") {
    window.gtag = function () { window.dataLayer.push(arguments); };
  }

  var hasJsCommand = window.dataLayer.some(function (entry) {
    return entry && entry[0] === "js";
  });
  if (!hasJsCommand) window.gtag("js", new Date());

  measurementIds.forEach(function (id) {
    var configured = window.dataLayer.some(function (entry) {
      return entry && entry[0] === "config" && entry[1] === id;
    });
    if (!configured) window.gtag("config", id);
  });

  var hasGtagLoader = Array.prototype.some.call(document.scripts, function (script) {
    return (script.src || "").indexOf("googletagmanager.com/gtag/js") !== -1;
  });
  if (!hasGtagLoader) {
    var loader = document.createElement("script");
    loader.async = true;
    loader.src = "https://www.googletagmanager.com/gtag/js?id=G-ZPV8JCZYVZ";
    (document.head || document.documentElement).appendChild(loader);
  }

  function send(name, params) {
    if (!consent.analytics || typeof window.gtag !== "function") return;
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
    "frndlytv.com", "peacocktv.com", "paramountplus.com"
  ];

  document.addEventListener("click", function (event) {
    var link = event.target && event.target.closest ? event.target.closest("a") : null;
    if (!link) return;
    var href = link.getAttribute("href") || "";
    var linkText = String(link.textContent || "").trim().slice(0, 80);

    if (/^tel:/i.test(href)) {
      send("phone_click", { link_text: "phone link" });
      return;
    }

    if (/^mailto:/i.test(href)) {
      send("email_click", {
        email_domain: (href.split("@")[1] || "").split(/[?#]/)[0].toLowerCase(),
        link_text: "email link"
      });
      return;
    }

    if (/^\/check-address(?:[?#]|$)/i.test(href)) {
      send("address_checker_click", { link_text: linkText });
    }

    var host = "";
    try { host = new URL(link.href, window.location.href).hostname.toLowerCase(); } catch (error) {}
    if (host && providerDomains.some(function (domain) {
      return host === domain || host.endsWith("." + domain);
    })) {
      var providerPath = "";
      try {
        var providerUrl = new URL(link.href, window.location.href);
        providerPath = providerUrl.origin + providerUrl.pathname;
      } catch (error) {}
      send("provider_click", {
        provider_domain: host,
        link_text: linkText,
        link_url: providerPath
      });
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

  // First-party CRM visitor beacon. Session IDs are random and scoped to this tab.
  // Never send IP addresses, form values, ZIP codes, or street addresses.
  try {
    if (!consent.analytics) return;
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
    var crmSentPage = false;
    function crmBeacon(type) {
      var payload = JSON.stringify({
        session_id: crmSession,
        event_type: type,
        page_path: window.location.pathname.slice(0, 180)
      });
      if (navigator.sendBeacon) {
        navigator.sendBeacon("https://collect.uscableinternet.com/event",
          new Blob([payload], { type: "application/json" }));
      } else {
        fetch("https://collect.uscableinternet.com/event", {
          method: "POST", mode: "cors", keepalive: true,
          headers: { "content-type": "application/json" }, body: payload
        }).catch(function () {});
      }
    }
    window.uciCrmEvent = function (type) {
      var allowed = ["address_check_home_submit", "address_check_submit", "address_check_results", "address_check_error"];
      if (allowed.indexOf(type) !== -1) crmBeacon(type);
    };
    crmBeacon("page_view");
    window.setInterval(function () { crmBeacon("heartbeat"); }, 60000);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) crmBeacon("heartbeat");
    });
    document.addEventListener("click", function (event) {
      var a = event.target && event.target.closest ? event.target.closest("a") : null;
      if (!a) return;
      var host = "";
      try { host = new URL(a.href, location.href).hostname.toLowerCase(); } catch (error) {}
      if (providerDomains.some(function (domain) { return host === domain || host.endsWith("." + domain); })) crmBeacon("provider_click");
      if (/^tel:/i.test(a.getAttribute("href") || "")) crmBeacon("phone_click");
      if (/^mailto:/i.test(a.getAttribute("href") || "")) crmBeacon("email_click");
      if (/^\/check-address(?:[?#]|$)/i.test(a.getAttribute("href") || "")) crmBeacon("address_checker_click");
    });
  } catch (error) {}

  var cookieManager = document.createElement("script");
  cookieManager.src = "/cookie-consent.js?v=1";
  cookieManager.defer = true;
  document.head.appendChild(cookieManager);

})();
