/* Browser notifications for new website chat messages and incoming CRM email. */
(function () {
  "use strict";
  var button = document.getElementById("crmEnableNotifications");
  var status = document.getElementById("crmBrowserNotificationStatus");
  if (!button || !status) return;

  var STORAGE_KEY = "uci_crm_notification_state_v1";
  var state = null;
  var busy = false;
  var timer = null;

  function readState() {
    try {
      var value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      return value && typeof value === "object" ? value : null;
    } catch (error) { return null; }
  }
  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (error) {}
  }
  function dateValue(value) {
    if (!value) return 0;
    var text = String(value);
    var date = new Date(text.indexOf("T") >= 0 ? text : text.replace(" ", "T") + "Z");
    return Number.isNaN(date.getTime()) ? 0 : date.getTime();
  }
  function setPermissionLabel() {
    if (!("Notification" in window)) {
      button.disabled = true;
      button.textContent = "Notifications unavailable";
      status.textContent = "This browser does not support desktop notifications.";
      return;
    }
    if (Notification.permission === "granted") {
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
  function openTab(name, selector) {
    var tab = document.querySelector('[data-tab-button="' + name + '"]');
    if (tab) tab.click();
    if (selector) window.setTimeout(function () {
      var target = document.querySelector(selector);
      if (target) target.click();
    }, 800);
  }
  function notify(title, body, tag, tab, selector) {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    try {
      var note = new Notification(title, { body: body, tag: tag, icon: "/favicon.svg", requireInteraction: false });
      note.onclick = function () {
        window.focus();
        openTab(tab, selector);
        note.close();
      };
    } catch (error) {}
  }
  async function getJson(url) {
    var response = await fetch(url, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
    var data = await response.json().catch(function () { return {}; });
    if (!response.ok) throw new Error(data.error || "Unable to check CRM notifications.");
    return data;
  }
  async function poll() {
    if (busy) return;
    busy = true;
    try {
      var results = await Promise.all([
        getJson("/admin/stats/api/emails"),
        getJson("/admin/stats/api/chat/conversations?status=all")
      ]);
      var emailData = results[0], chatData = results[1];
      var messages = emailData.messages || [];
      var incoming = messages.filter(function (item) { return item.direction === "inbound"; });
      var conversations = chatData.conversations || [];
      var chatUnread = conversations.filter(function (item) { return Number(item.unread_for_admin) === 1; }).length;
      var emailBadge = document.getElementById("emailUnreadBadge");
      var chatBadge = document.getElementById("chatUnreadBadge");
      if (emailBadge) {
        emailBadge.textContent = String(emailData.unread || 0);
        emailBadge.hidden = !(Number(emailData.unread) > 0);
      }
      if (chatBadge) {
        chatBadge.textContent = chatUnread > 99 ? "99+" : String(chatUnread);
        chatBadge.hidden = chatUnread === 0;
      }

      var maxEmailId = incoming.reduce(function (max, item) { return Math.max(max, Number(item.id) || 0); }, 0);
      var now = Date.now();
      if (!state) {
        state = { lastEmailId: maxEmailId, chats: {}, lastPoll: now };
        conversations.forEach(function (item) { state.chats[item.id] = item.last_message_at || ""; });
        saveState();
        return;
      }

      incoming.slice().sort(function (a, b) { return Number(a.id) - Number(b.id); }).forEach(function (item) {
        var id = Number(item.id) || 0;
        if (id > Number(state.lastEmailId || 0)) {
          notify(
            "New email received",
            (item.sender_email || "Unknown sender") + " · " + (item.subject || "(no subject)"),
            "uci-email-" + id,
            "email",
            '[data-email-open="' + id + '"]'
          );
        }
      });
      state.lastEmailId = Math.max(Number(state.lastEmailId || 0), maxEmailId);

      var knownChats = state.chats || {};
      conversations.forEach(function (item) {
        var key = String(item.id || "");
        if (!key) return;
        var current = item.last_message_at || "";
        var previous = knownChats[key] || "";
        var isNewMessage = current && dateValue(current) > (previous ? dateValue(previous) : Number(state.lastPoll || 0));
        if (isNewMessage && item.last_sender === "visitor") {
          notify(
            "New website chat message",
            (item.visitor_name || "Website visitor") + " · " + String(item.last_message || "Sent a message").slice(0, 140),
            "uci-chat-" + key + "-" + current,
            "chat",
            '[data-chat-open="' + key + '"]'
          );
        }
        knownChats[key] = current;
      });
      var keys = Object.keys(knownChats);
      if (keys.length > 60) keys.slice(0, keys.length - 60).forEach(function (key) { delete knownChats[key]; });
      state.chats = knownChats;
      state.lastPoll = now;
      saveState();
    } catch (error) {
      status.textContent = "Could not check alerts. CRM will retry automatically.";
    } finally {
      busy = false;
    }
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
  poll();
  timer = window.setInterval(poll, 15000);
  window.addEventListener("focus", poll);
  window.addEventListener("beforeunload", function () { if (timer) window.clearInterval(timer); });
})();
