/* Reliable, visible Web Push enrollment diagnostics for the private CRM. */
(function () {
  "use strict";
  var button = document.getElementById("crmEnablePush");
  var testButton = document.getElementById("crmTestPush");
  var status = document.getElementById("crmPushNotificationStatus");
  if (!button || !status) return;

  var API = "/admin/stats/api/push/";
  var busy = false;
  function say(message) { status.textContent = message; }
  function setBusy(value) {
    busy = value;
    button.disabled = value;
    if (testButton) testButton.disabled = value;
  }
  function decodeKey(value) {
    var base64 = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
    base64 += "=".repeat((4 - base64.length % 4) % 4);
    var raw = atob(base64), bytes = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes;
  }
  async function request(path, options) {
    var response;
    try {
      response = await fetch(API + path, Object.assign({
        credentials: "same-origin", cache: "no-store",
        headers: { "Accept": "application/json", "Content-Type": "application/json" }
      }, options || {}));
    } catch (error) {
      throw new Error("Network error contacting the CRM. Check your connection and reload the page.");
    }
    var type = response.headers.get("content-type") || "";
    var data = type.indexOf("application/json") >= 0
      ? await response.json().catch(function () { return {}; })
      : {};
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new Error("Cloudflare Access did not authorize this request. Sign in to the CRM again, then retry.");
      }
      throw new Error((data && (data.error || data.message)) || ("CRM push API returned HTTP " + response.status + "."));
    }
    if (!type.includes("application/json")) {
      throw new Error("The CRM push API returned a non-JSON response. Your Access session may have expired.");
    }
    return data;
  }
  function browserSupportMessage() {
    if (!window.isSecureContext) return "Phone push requires HTTPS. Open the official uscableinternet.com CRM address.";
    if (!("Notification" in window)) return "This browser does not support notifications. Open the CRM in current Chrome on Android.";
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      return "This browser does not support background Web Push. Use current Chrome on Android, not an in-app browser.";
    }
    return "";
  }
  async function enroll() {
    if (busy) return;
    var unsupported = browserSupportMessage();
    if (unsupported) { say(unsupported); return; }
    setBusy(true);
    say("Step 1 of 3: requesting notification permission…");
    try {
      var permission = Notification.permission;
      if (permission !== "granted") permission = await Notification.requestPermission();
      if (permission !== "granted") {
        throw new Error(permission === "denied"
          ? "Notifications are blocked for this site. In Android Settings, allow notifications for Chrome and this website, then reload."
          : "Notification permission was not granted. Tap Enable phone push and choose Allow.");
      }
      say("Step 2 of 3: connecting to the CRM push service…");
      var config = await request("config");
      if (!config.publicKey) throw new Error("The CRM has no VAPID public key configured.");
      say("Step 3 of 3: registering this phone…");
      var registration = await navigator.serviceWorker.register("/admin/stats/sw.js", {
        scope: "/admin/stats/", updateViaCache: "none"
      });
      await navigator.serviceWorker.ready;
      var subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeKey(config.publicKey)
        });
      }
      await request("subscriptions", {
        method: "POST",
        body: JSON.stringify(subscription.toJSON())
      });
      button.textContent = "Phone push enabled";
      button.disabled = false;
      if (testButton) testButton.disabled = false;
      say("Phone registered successfully. Tap Send test alert to verify delivery.");
    } catch (error) {
      button.textContent = "Enable phone push";
      button.disabled = false;
      say(error && error.message ? error.message : "Phone push setup failed unexpectedly. Reload the CRM and try again.");
    } finally {
      busy = false;
    }
  }
  async function sendTest() {
    if (busy || !testButton) return;
    setBusy(true);
    say("Sending a test notification…");
    try {
      var result = await request("test", { method: "POST", body: "{}" });
      if (result.sent > 0) {
        say("Test notification accepted by the push service. Check the Android notification shade.");
      } else {
        var first = result.devices && result.devices[0];
        var detail = first && (first.detail || (first.status ? "HTTP " + first.status : ""));
        say(result.configured === false
          ? "The server's VAPID private key is not configured."
          : "No phone accepted the test (" + (result.attempted || 0) + " subscription(s) checked" + (detail ? "; " + detail : "") + ").");
      }
    } catch (error) {
      say(error && error.message ? error.message : "Test notification failed.");
    } finally {
      setBusy(false);
      testButton.disabled = false;
    }
  }

  button.addEventListener("click", enroll);
  if (testButton) testButton.addEventListener("click", sendTest);

  var unsupported = browserSupportMessage();
  if (unsupported) {
    say(unsupported);
    if (!("Notification" in window) || !("PushManager" in window)) {
      button.disabled = false;
    }
    return;
  }
  navigator.serviceWorker.getRegistration("/admin/stats/").then(async function (registration) {
    if (!registration) return;
    var subscription = await registration.pushManager.getSubscription();
    if (!subscription) return;
    button.textContent = "Reconnect phone push";
    say("A browser subscription exists. Tap Enable phone push to verify it is saved in the CRM.");
  }).catch(function () {
    say("Could not inspect this browser's push subscription. Tap Enable phone push to retry.");
  });
})();
