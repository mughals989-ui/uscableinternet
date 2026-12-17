/* Access-protected live chat inbox for the existing CRM dashboard. */
(function () {
  "use strict";
  var tab = document.querySelector('[data-tab-button="chat"]');
  var list = document.getElementById("chatConversationList");
  var thread = document.getElementById("chatThread");
  var replyForm = document.getElementById("chatReplyForm");
  if (!tab || !list || !thread || !replyForm) return;

  var selectedId = "";
  var selectedStatus = "open";
  var loading = false;
  var refreshTimer = null;
  var listRefreshTimer = null;
  var lastLoadedMessageId = 0;
  var $ = function (id) { return document.getElementById(id); };
  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function dateLabel(value) {
    if (!value) return "—";
    var date = new Date(String(value).replace(" ", "T") + (String(value).endsWith("Z") ? "" : "Z"));
    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
  }
  async function api(path, options) {
    var response = await fetch("/admin/stats/api/chat" + path, Object.assign({
      method: "GET", credentials: "same-origin", cache: "no-store",
      headers: { Accept: "application/json" }
    }, options || {}));
    var data = await response.json().catch(function () { return {}; });
    if (!response.ok) throw new Error(data.error || "Chat request failed (" + response.status + ").");
    return data;
  }
  function showError(target, error) {
    target.innerHTML = '<div class="empty">' + escapeHtml(error.message || "Unable to load chat.") + "</div>";
  }
  async function loadConversations() {
    if (loading) return;
    loading = true;
    list.innerHTML = '<div class="empty">Loading conversations…</div>';
    try {
      var data = await api("/conversations?status=" + encodeURIComponent($("chatStatusFilter").value));
      var rows = data.conversations || [];
      var unread = rows.filter(function (item) { return Number(item.unread_for_admin) === 1; }).length;
      var badge = $("chatUnreadBadge");
      badge.textContent = unread > 99 ? "99+" : String(unread);
      badge.hidden = unread === 0;
      list.innerHTML = rows.length ? rows.map(function (item) {
        var active = item.id === selectedId ? " is-selected" : "";
        var unreadMark = Number(item.unread_for_admin) === 1 ? '<span class="chat-unread">New</span>' : "";
        return '<button type="button" class="chat-conversation' + active + '" data-chat-open="' + escapeHtml(item.id) + '">' +
          '<span class="chat-conversation-top"><strong>' + escapeHtml(item.visitor_name || "Website visitor") + '</strong>' + unreadMark + '</span>' +
          '<span class="chat-conversation-preview">' + escapeHtml(item.last_message || "") + '</span>' +
          '<span class="chat-conversation-meta">' + escapeHtml(item.visitor_email || "No email provided") + ' · ' + escapeHtml(dateLabel(item.last_message_at)) + '</span>' +
        '</button>';
      }).join("") : '<div class="empty">No ' + escapeHtml(selectedStatus) + ' conversations yet.</div>';
      selectedStatus = $("chatStatusFilter").value;
    } catch (error) {
      showError(list, error);
    } finally {
      loading = false;
    }
  }
  async function loadMessages(incremental) {
    if (!selectedId) return;
    try {
      var after = incremental ? lastLoadedMessageId : 0;
      var endpoint = "/conversations/" + encodeURIComponent(selectedId) + "/messages" + (after ? "?after=" + after : "");
      var data = await api(endpoint);
      var rows = data.messages || [];
      var html = rows.map(function (item) {
        var admin = item.sender === "admin";
        return '<article class="chat-message ' + (admin ? "chat-message-admin" : "chat-message-visitor") + '">' +
          '<strong>' + (admin ? "You · Support" : "Customer") + '</strong>' +
          '<p>' + escapeHtml(item.message) + '</p><small>' + escapeHtml(dateLabel(item.created_at)) + '</small></article>';
      }).join("");
      if (incremental) {
        var empty = thread.querySelector(".empty");
        if (empty) thread.innerHTML = "";
        if (html) thread.insertAdjacentHTML("beforeend", html);
      } else {
        thread.innerHTML = html || '<div class="empty">No messages in this conversation.</div>';
      }
      lastLoadedMessageId = rows.reduce(function (max, item) { return Math.max(max, Number(item.id) || 0); }, lastLoadedMessageId);
      thread.scrollTop = thread.scrollHeight;
      $("chatReplyForm").hidden = false;
      return data;
    } catch (error) {
      showError(thread, error);
    }
  }
  async function openConversation(id) {
    selectedId = id;
    $("chatSelectedTitle").textContent = "Conversation";
    $("chatSelectedMeta").textContent = "Loading customer details…";
    $("chatConversationActions").hidden = false;
    replyForm.hidden = true;
    lastLoadedMessageId = 0;
    try {
      var data = await loadMessages(false);
      await api("/conversations/" + encodeURIComponent(id) + "/read", { method: "POST" });
      await loadConversations();
      var item = data && data.conversation;
      if (item) {
        $("chatSelectedTitle").textContent = item.visitor_name || "Website visitor";
        $("chatSelectedMeta").textContent = (item.visitor_email || "No email provided") + " · " + item.status;
        $("chatCloseConversation").textContent = item.status === "closed" ? "Reopen" : "Close conversation";
        $("chatCloseConversation").dataset.nextStatus = item.status === "closed" ? "open" : "closed";
      }
    } catch (error) {
      $("chatStatusMessage").textContent = error.message;
    }
  }
  list.addEventListener("click", function (event) {
    var button = event.target.closest("[data-chat-open]");
    if (button) openConversation(button.dataset.chatOpen);
  });
  $("chatStatusFilter").addEventListener("change", function () {
    selectedId = "";
    $("chatConversationActions").hidden = true;
    replyForm.hidden = true;
    thread.innerHTML = '<div class="empty">Select a conversation to read and reply.</div>';
    loadConversations();
  });
  $("chatReload").addEventListener("click", function () {
    loadConversations();
    if (selectedId) loadMessages(false);
  });
  replyForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    var message = replyForm.elements.message.value.trim();
    if (!selectedId || !message) return;
    var button = replyForm.querySelector("button[type=submit]");
    button.disabled = true;
    $("chatStatusMessage").textContent = "Sending reply…";
    try {
      await api("/conversations/" + encodeURIComponent(selectedId) + "/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ message: message })
      });
      replyForm.reset();
      $("chatStatusMessage").textContent = "Reply sent in chat. No email was sent.";
      await loadMessages(true);
      await loadConversations();
    } catch (error) {
      $("chatStatusMessage").textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
  $("chatCloseConversation").addEventListener("click", async function () {
    if (!selectedId) return;
    var nextStatus = this.dataset.nextStatus || "closed";
    this.disabled = true;
    try {
      await api("/conversations/" + encodeURIComponent(selectedId) + "/status", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ status: nextStatus })
      });
      $("chatStatusMessage").textContent = nextStatus === "closed" ? "Conversation closed." : "Conversation reopened.";
      await loadConversations();
      await openConversation(selectedId);
    } catch (error) {
      $("chatStatusMessage").textContent = error.message;
    } finally {
      this.disabled = false;
    }
  });
  $("chatDeleteConversation").addEventListener("click", async function () {
    if (!selectedId) return;
    if (!window.confirm("Permanently delete this conversation and all its messages? This cannot be undone.")) return;
    var conversationId = selectedId;
    this.disabled = true;
    try {
      await api("/conversations/" + encodeURIComponent(conversationId) + "/delete", { method: "DELETE" });
      selectedId = "";
      lastLoadedMessageId = 0;
      $("chatConversationActions").hidden = true;
      $("chatSelectedTitle").textContent = "Select a conversation";
      $("chatSelectedMeta").textContent = "Customer messages will appear here.";
      thread.innerHTML = '<div class="empty">Conversation deleted. Select another conversation to continue.</div>';
      replyForm.hidden = true;
      replyForm.reset();
      $("chatStatusMessage").textContent = "Conversation and messages permanently deleted.";
      await loadConversations();
    } catch (error) {
      $("chatStatusMessage").textContent = error.message;
    } finally {
      this.disabled = false;
    }
  });
  tab.addEventListener("click", function () {
    loadConversations();
    if (!refreshTimer) {
      refreshTimer = window.setInterval(function () {
        if (tab.classList.contains("is-active") && selectedId) loadMessages(true);
      }, 30000);
      listRefreshTimer = window.setInterval(function () {
        if (tab.classList.contains("is-active")) loadConversations();
      }, 120000);
    }
  });
})();
