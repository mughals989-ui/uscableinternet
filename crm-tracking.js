/* Deferred first-party CRM beacon. Country permission is checked before session storage or event collection. */
(function () {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (window.location.hostname !== "uscableinternet.com" && window.location.hostname !== "www.uscableinternet.com") return;

  function startCrmBeacon() {
    if (window.uciAnalyticsGranted !== true || window.uciCrmBeaconStarted || window.__uciCrmStatusPromise) return;
    window.__uciCrmStatusPromise = fetch("https://collect.uscableinternet.com/status", {
      method: "GET", mode: "cors", credentials: "omit", cache: "no-store"
    }).then(function (response) {
      if (!response.ok) throw new Error("CRM collection status unavailable");
      return response.json();
    }).then(function (status) {
      if (!status || status.allowed !== true) {
        try { sessionStorage.removeItem("uci_crm_session"); } catch (error) {}
        return false;
      }
      return true;
    }).catch(function () { return false; }).then(function (allowed) {
      if (!allowed || window.uciAnalyticsGranted !== true) return;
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
          var referrerHost = "";
          if (type === "page_view") {
            try {
              var sourceUrl = document.referrer ? new URL(document.referrer) : null;
              var sourceHost = sourceUrl ? sourceUrl.hostname.toLowerCase() : "";
              if (sourceHost && sourceHost !== "uscableinternet.com" && sourceHost !== "www.uscableinternet.com") referrerHost = sourceHost.slice(0, 180);
            } catch (error) {}
          }
          var payload = JSON.stringify({ session_id: crmSession, event_type: type, page_path: window.location.pathname.slice(0, 180), referrer_host: referrerHost || null });
          fetch("https://collect.uscableinternet.com/event", {
            method: "POST", mode: "cors", credentials: "omit", keepalive: true,
            headers: { "content-type": "text/plain;charset=UTF-8" }, body: payload
          }).catch(function () {});
        }
        window.uciCrmEvent = function (type) {
          var allowed = [
            "address_check_start", "address_check_home_submit", "address_check_submit", "address_check_results", "address_check_error", "rural_lead_submit", "affiliate_click",
            "provider_click", "phone_click", "email_click", "address_checker_click"
          ];
          if (allowed.indexOf(type) !== -1) crmBeacon(type);
        };
        document.addEventListener("click", function (event) {
          var link = event.target && event.target.closest ? event.target.closest("a[href]") : null;
          if (!link) return;
          var rel = String(link.getAttribute("rel") || "").toLowerCase().split(/\\s+/);
          if (rel.indexOf("sponsored") !== -1 || link.hasAttribute("data-affiliate")) {
            window.uciCrmEvent("affiliate_click");
          }
        });
        crmBeacon("page_view");
        var queued = Array.isArray(window.uciCrmQueue) ? window.uciCrmQueue.splice(0, 40) : [];
        queued.forEach(function (type) { window.uciCrmEvent(type); });
        // A four-minute heartbeat keeps the five-minute live-visitor window accurate without excessive D1 writes.
        window.setInterval(function () { crmBeacon("heartbeat"); }, 240000);
        document.addEventListener("visibilitychange", function () {
          if (!document.hidden) crmBeacon("heartbeat");
        });
      } catch (error) {}
    });
  }

  startCrmBeacon();
  window.addEventListener("uci:analytics-consent-changed", startCrmBeacon);
})();
