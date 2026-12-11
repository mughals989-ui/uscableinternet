/* Deferred first-party CRM beacon. Loaded after the page's initial load/idle period. */
(function () {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (window.location.hostname !== "uscableinternet.com" && window.location.hostname !== "www.uscableinternet.com") return;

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
      var queued = Array.isArray(window.uciCrmQueue) ? window.uciCrmQueue.splice(0, 40) : [];
      queued.forEach(function (type) { window.uciCrmEvent(type); });
      window.setInterval(function () { crmBeacon("heartbeat"); }, 60000);
      document.addEventListener("visibilitychange", function () {
        if (!document.hidden) crmBeacon("heartbeat");
      });
    } catch (error) {}
  }

  startCrmBeacon();
  window.addEventListener("uci:analytics-consent-changed", startCrmBeacon);
})();
