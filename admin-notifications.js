/* Lightweight CRM notification counters and browser alerts. */
(function () {
  "use strict";
  var button = document.getElementById("crmEnableNotifications");
  var status = document.getElementById("crmBrowserNotificationStatus");
  if (!button || !status) return;

  var STORAGE_KEY = "uci_crm_notification_state_v2";
  var state = null;
  var busy = false;
  var timer = null;
  var POLL_MS = 60000;

  function readState() {
    try {
      var value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      return value && typeof value === "object" ? value : null;
    } catch (error) { return null; }
  }
  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (error) {}
  }
  function setPermissionLabel() {
    if (!("Notification" in window)) {
      button.disabled = true;
      button.textContent = "Notifications unavailable";
      status.textContent = "This browser does not support desktop notifications.";
    } else if (Notification.permission === "granted") {
      button.textContent = "Notifications enabled";
      button.disabled = true;
      status.textContent = "New chat and email alerts are enabled.";
    } else if (Notification.permission === "denied") {
      button.textContent = "Notifications blocked";
      button.disabled = true;
      status.textContent = "Allow notifications for this site in browser settings.";
    } else {
      button.textContent = "Enable notifications";
      button.disabled = false;
      status.textContent = "Turn on alerts for new customer messages.";
    }
  }
  function notify(title, body, tag, tab) {
    if (!("Notification" in window) || Notification.permission !== "granted" || !document.hidden) return;
    try {
      var note = new Notification(title, { body: body, tag: tag, icon: "/favicon.svg", requireInteraction: false });
      note.onclick = function () {
        window.focus();
        var target = document.querySelector('[data-tab-button="' + tab + '"]');
        if (target) target.click();
        note.close();
      };
    } catch (error) {}
  }
  async function poll() {
    if (busy || document.visibilityState !== "visible") return;
    busy = true;
    try {
      var response = await fetch("/admin/stats/api/v2/counters", {
        credentials: "same-origin",
        cache: "no-store",
        headers: { Accept: "application/json" }
      });
      var payload = await response.json().catch(function () { return {}; });
      if (!response.ok || !payload.ok || !payload.data) throw new Error("Unable to check CRM counters.");
      var data = payload.data;
      var emailCount = Number(data.unread_emails) || 0;
      var chatCount = Number(data.unread_chats) || 0;
      var emailBadge = document.getElementById("emailUnreadBadge");
      var chatBadge = document.getElementById("chatUnreadBadge");
      if (emailBadge) {
        emailBadge.textContent = String(emailCount);
        emailBadge.hidden = emailCount === 0;
      }
      if (chatBadge) {
        chatBadge.textContent = chatCount > 99 ? "99+" : String(chatCount);
        chatBadge.hidden = chatCount === 0;
      }
      if (!state) {
        state = { unread_emails: emailCount, unread_chats: chatCount };
        saveState();
        return;
      }
      if (emailCount > Number(state.unread_emails || 0)) {
        notify("New CRM email", "You have " + (emailCount - Number(state.unread_emails || 0)) + " new unread email(s).", "uci-email-counter", "email");
      }
      if (chatCount > Number(state.unread_chats || 0)) {
        notify("New website chat", "You have " + (chatCount - Number(state.unread_chats || 0)) + " new unread chat(s).", "uci-chat-counter", "chat");
      }
      state = { unread_emails: emailCount, unread_chats: chatCount };
      saveState();
    } catch (error) {
      status.textContent = "Could not refresh CRM counters. The dashboard will retry.";
    } finally {
      busy = false;
    }
  }
  function stopPolling() {
    if (timer) window.clearInterval(timer);
    timer = null;
  }
  function startPolling() {
    stopPolling();
    if (document.visibilityState !== "visible") return;
    poll();
    timer = window.setInterval(poll, POLL_MS);
  }
  button.addEventListener("click", async function () {
    if (!("Notification" in window)) return;
    try {
      var permission = await Notification.requestPermission();
      setPermissionLabel();
      if (permission === "granted") {
        status.textContent = "Notifications enabled. New incoming chat and email will alert this browser.";
        await poll();
      }
    } catch (error) {
      status.textContent = "Could not enable notifications in this browser.";
    }
  });
  setPermissionLabel();
  state = readState();
  startPolling();
  document.addEventListener("visibilitychange", startPolling);
  window.addEventListener("focus", startPolling);
  window.addEventListener("beforeunload", stopPolling);
})();
