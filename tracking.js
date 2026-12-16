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
    if (crmType) queueCrmEvent(crmType);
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
    queueCrmEvent("address_check_home_submit");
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

  // CRM tracking is non-critical to the page's first interaction. Load it
  // after the page load/idle period, while queueing events that happen first.
  window.uciCrmQueue = window.uciCrmQueue || [];
  function queueCrmEvent(type) {
    if (typeof window.uciCrmEvent === "function") {
      window.uciCrmEvent(type);
      return;
    }
    if (window.uciCrmQueue.length < 40) window.uciCrmQueue.push(type);
  }
  window.uciQueueCrmEvent = queueCrmEvent;
  window.addEventListener("uci:analytics-consent-changed", function () {
    if (window.uciAnalyticsGranted === true) scheduleCrmTracking();
  });

  var crmLoadScheduled = false;
  function loadCrmTracking() {
    if (window.__uciCrmLoaderStarted) return;
    window.__uciCrmLoaderStarted = true;
    var script = document.createElement("script");
    script.src = "/crm-tracking.js?v=1";
    script.async = true;
    script.onerror = function () { window.__uciCrmLoaderStarted = false; };
    document.head.appendChild(script);
  }
  function scheduleCrmTracking() {
    if (crmLoadScheduled || window.__uciCrmLoaderStarted) return;
    crmLoadScheduled = true;
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(loadCrmTracking, { timeout: 1800 });
    } else {
      window.setTimeout(loadCrmTracking, 900);
    }
  }
  if (document.readyState === "complete") scheduleCrmTracking();
  else window.addEventListener("load", scheduleCrmTracking, { once: true });


  // Customer chat is independent of analytics consent. It loads after the page
  // finishes so the support control does not compete with page rendering.
  function loadLiveChatWidget() {
    if (window.__uciLiveChatLoaderStarted) return;
    window.__uciLiveChatLoaderStarted = true;
    var chatScript = document.createElement("script");
    chatScript.src = "/live-chat.js?v=1";
    chatScript.async = true;
    chatScript.onerror = function () { window.__uciLiveChatLoaderStarted = false; };
    document.head.appendChild(chatScript);
  }
  if (document.readyState === "complete") loadLiveChatWidget();
  else window.addEventListener("load", loadLiveChatWidget, { once: true });

})();
