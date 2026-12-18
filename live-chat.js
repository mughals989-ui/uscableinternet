/* Lightweight, first-party live chat. No analytics event or email is sent by this widget. */
(function () {
  "use strict";
  if (window.__uciLiveChatMounted || !document.body) return;
  if (location.hostname !== "uscableinternet.com" && location.hostname !== "www.uscableinternet.com") return;
  if (location.pathname === "/admin" || location.pathname.indexOf("/admin/") === 0) return;
  window.__uciLiveChatMounted = true;

  var KEYS = {
    id: "uci_live_chat_conversation_id",
    token: "uci_live_chat_token",
    last: "uci_live_chat_last_message_id"
  };
  var state = { open: false, polling: null, sending: false, id: "", token: "", lastId: 0 };
  try {
    state.id = sessionStorage.getItem(KEYS.id) || "";
    state.token = sessionStorage.getItem(KEYS.token) || "";
    state.lastId = Number(sessionStorage.getItem(KEYS.last) || 0);
  } catch (error) {}

  var style = document.createElement("style");
  style.textContent = [
    "#uci-live-chat{position:fixed;right:22px;bottom:22px;z-index:9998;font:14px/1.45 system-ui,-apple-system,'Segoe UI',sans-serif;color:#172b4d}",
    "#uci-live-chat *{box-sizing:border-box}",
    "#uci-chat-launch{display:flex;align-items:center;gap:9px;border:0;border-radius:999px;padding:13px 18px;background:#173f78;color:#fff;font:700 14px system-ui;box-shadow:0 8px 28px #102b4d40;cursor:pointer}",
    "#uci-chat-launch:hover{background:#24589a}",
    "#uci-chat-panel{position:absolute;right:0;bottom:64px;width:min(370px,calc(100vw - 28px));height:min(540px,calc(100dvh - 115px));max-height:calc(100dvh - 95px);display:flex;flex-direction:column;overflow:hidden;background:#fff;border:1px solid #dce5f1;border-radius:18px;box-shadow:0 18px 55px #102b4d35}",
    "#uci-chat-panel[hidden]{display:none}",
    "#uci-chat-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:15px 16px;background:#17365f;color:#fff}",
    "#uci-chat-head strong{display:block;font-size:14px}#uci-chat-head small{display:block;color:#d5e3f5;font-size:11px;margin-top:2px}",
    "#uci-chat-close{border:0;background:transparent;color:#fff;font-size:23px;line-height:1;cursor:pointer;padding:3px 6px}",
    "#uci-chat-thread{flex:1;min-height:0;overflow:auto;padding:15px;background:#f6f8fc;display:flex;flex-direction:column;gap:9px}",
    ".uci-chat-note{color:#687891;font-size:12px;text-align:center;padding:4px 10px}",
    ".uci-chat-bubble{max-width:86%;padding:10px 12px;border-radius:13px;background:#fff;border:1px solid #e4eaf2;white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px}",
    ".uci-chat-bubble.uci-visitor{align-self:flex-end;background:#eaf1ff;border-color:#d7e4ff}",
    ".uci-chat-bubble.uci-admin{align-self:flex-start}",
    ".uci-chat-bubble small{display:block;color:#8190a5;font-size:10px;margin-top:5px}",
    "#uci-chat-start,#uci-chat-reply{padding:13px 14px;border-top:1px solid #e8edf4;background:#fff;min-height:0}",
    "#uci-chat-start{display:flex;flex:1 1 0;flex-direction:column;min-height:0;max-height:none;overflow:hidden;padding:0 14px 10px}","#uci-chat-fields-scroll{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;scrollbar-gutter:stable;padding-top:13px}","#uci-chat-form-footer{flex:0 0 auto;padding:9px 0 max(4px,env(safe-area-inset-bottom));background:#fff;border-top:1px solid #e8edf4}","#uci-chat-panel:has(#uci-chat-start:not([hidden])) #uci-chat-thread{flex:0 1 auto;max-height:22%;min-height:48px}","#uci-chat-panel:has(#uci-chat-reply:not([hidden])) #uci-chat-thread{flex:1 1 auto;max-height:none}",
    "#uci-chat-start[hidden],#uci-chat-reply[hidden]{display:none}",
    "#uci-live-chat input,#uci-live-chat textarea,#uci-live-chat select{display:block;width:100%;border:1px solid #d9e2ee;border-radius:9px;padding:10px 11px;margin:0 0 8px;font:13px system-ui;color:#172b4d;background:#fff}","#uci-live-chat .uci-chat-field-label{display:block;margin:5px 0 4px;color:#43536b;font-size:11px;font-weight:650}","#uci-chat-tv-questions[hidden]{display:none}",
    "#uci-live-chat textarea{min-height:76px;resize:vertical}",
    "#uci-live-chat button[type=submit]{position:sticky;bottom:0;z-index:1;width:100%;border:0;border-radius:9px;padding:11px;background:#2864c8;color:#fff;font:700 13px system-ui;cursor:pointer;box-shadow:0 -5px 12px #ffffff}",
    "#uci-chat-live-agent{width:100%;border:1px solid #2864c8;border-radius:9px;padding:10px;margin:0 0 10px;background:#fff;color:#2057a5;font:700 13px system-ui;cursor:pointer}",
    "#uci-live-chat button[disabled]{opacity:.6;cursor:wait}",
    "#uci-chat-status{min-height:17px;margin-top:7px;color:#687891;font-size:11px}",
    ".uci-chat-honey{position:absolute!important;left:-10000px!important;width:1px!important;height:1px!important;overflow:hidden!important}",
    "@media(max-width:520px){#uci-live-chat{right:12px;bottom:12px}#uci-chat-launch{padding:12px 15px}#uci-chat-panel{right:-2px;bottom:60px;width:calc(100vw - 24px);height:min(560px,calc(100dvh - 95px));max-height:calc(100dvh - 80px)}#uci-chat-start{max-height:70%}} "
  ].join("");
  document.head.appendChild(style);

  var root = document.createElement("div");
  root.id = "uci-live-chat";
  root.innerHTML =
    '<section id="uci-chat-panel" aria-label="Live customer chat" hidden>' +
      '<header id="uci-chat-head"><div><strong>US Cable Internet Support</strong><small>Chat with our team</small></div><button id="uci-chat-close" type="button" aria-label="Close chat">×</button></header>' +
      '<div id="uci-chat-thread" role="log" aria-live="polite"><div class="uci-chat-note">Hi! Send us a message and a team member will reply here. For immediate assistance, call 888-630-3881.</div></div>' +
      '<form id="uci-chat-start"><div id="uci-chat-fields-scroll"><button id="uci-chat-live-agent" type="button">Skip questions — chat with a live agent</button><p class="uci-chat-note" style="text-align:left;padding:0 0 8px">Or answer a few quick questions so we can direct you to the right team.</p><label class="uci-chat-field-label" for="uci-chat-service">What are you looking for?</label><select name="service" id="uci-chat-service"><option value="">Choose a service (optional)</option><option>Home Internet</option><option>TV</option><option>Wireless Internet</option><option>Mobile Phone</option><option>Home Phone</option><option>Internet + TV bundle</option><option>Not sure yet</option></select><label class="uci-chat-field-label" for="uci-chat-provider">Which provider are you currently using or considering?</label><input name="provider" id="uci-chat-provider" maxlength="100" placeholder="e.g. Xfinity, Spectrum, AT&T, DIRECTV (optional)"><div id="uci-chat-tv-questions" hidden><label class="uci-chat-field-label" for="uci-chat-channels">For TV: which channels or packages do you want?</label><input name="channels" id="uci-chat-channels" maxlength="300" placeholder="e.g. ESPN, local channels, sports, news"><label class="uci-chat-field-label" for="uci-chat-tv-type">What kind of TV service?</label><select name="tv_type" id="uci-chat-tv-type"><option value="">No preference</option><option>Live TV</option><option>Streaming TV</option><option>Satellite TV</option><option>Cable TV</option></select></div><label class="uci-chat-field-label" for="uci-chat-zip">What ZIP code is the service for?</label><input name="zip" id="uci-chat-zip" inputmode="numeric" maxlength="10" placeholder="U.S. ZIP code (optional)"><label class="uci-chat-field-label" for="uci-chat-message">Anything else we should know?</label><textarea name="message" id="uci-chat-message" maxlength="1500" required placeholder="Tell us what you need, your preferred speed, budget, or questions…"></textarea><input name="name" maxlength="80" autocomplete="name" placeholder="Your name (optional)"><input name="email" type="email" maxlength="254" autocomplete="email" placeholder="Email for a reply (optional)"><label class="uci-chat-honey">Leave this field empty<input name="website" tabindex="-1" autocomplete="off"></label></div><div id="uci-chat-form-footer"><button type="submit">Submit request</button><div id="uci-chat-start-status" role="status" aria-live="polite"></div></div></form>' +
      '<form id="uci-chat-reply" hidden><textarea name="message" maxlength="1500" required placeholder="Write your message…"></textarea><button type="submit">Send message</button><div id="uci-chat-status" role="status" aria-live="polite"></div></form>' +
    '</section>' +
    '<button id="uci-chat-launch" type="button" aria-expanded="false" aria-controls="uci-chat-panel"><span aria-hidden="true">●</span> Chat with us</button>';
  document.body.appendChild(root);

  var panel = document.getElementById("uci-chat-panel");
  var launch = document.getElementById("uci-chat-launch");
  var thread = document.getElementById("uci-chat-thread");
  var startForm = document.getElementById("uci-chat-start");
  var replyForm = document.getElementById("uci-chat-reply");
  var startStatus = document.getElementById("uci-chat-start-status");
  var status = document.getElementById("uci-chat-status");
  var serviceSelect = document.getElementById("uci-chat-service");
  var tvQuestions = document.getElementById("uci-chat-tv-questions");
  serviceSelect.addEventListener("change", function () { tvQuestions.hidden = serviceSelect.value !== "TV" && serviceSelect.value !== "Internet + TV bundle"; });

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function saveSession() {
    try {
      sessionStorage.setItem(KEYS.id, state.id);
      sessionStorage.setItem(KEYS.token, state.token);
      sessionStorage.setItem(KEYS.last, String(state.lastId));
    } catch (error) {}
  }
  function appendMessage(message) {
    if (!message || !message.id || Number(message.id) <= state.lastId) return;
    var bubble = document.createElement("div");
    bubble.className = "uci-chat-bubble " + (message.sender === "admin" ? "uci-admin" : "uci-visitor");
    bubble.innerHTML = escapeHtml(message.message) + "<small>" + (message.sender === "admin" ? "Support team" : "You") + " · " + escapeHtml(new Date(message.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })) + "</small>";
    thread.appendChild(bubble);
    state.lastId = Number(message.id);
    saveSession();
    thread.scrollTop = thread.scrollHeight;
  }
  function showConversation() {
    startForm.hidden = true;
    replyForm.hidden = false;
  }
  function showStartForm() {
    startForm.hidden = false;
    replyForm.hidden = true;
  }
  async function request(path, payload) {
    var response = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(payload)
    });
    var data = await response.json().catch(function () { return {}; });
    if (!response.ok) throw new Error(data.error || "Chat is temporarily unavailable.");
    return data;
  }
  async function poll() {
    if (!state.id || !state.token || !state.open) return;
    try {
      var data = await request("/chat-api/messages", {
        conversation_id: state.id, token: state.token, after: state.lastId
      });
      (data.messages || []).forEach(appendMessage);
      if (data.status === "closed") status.textContent = "This conversation is closed. Sending another message will reopen it.";
      else status.textContent = "Our team will reply here when available.";
    } catch (error) {
      if (/not found/i.test(error.message)) {
        state.id = ""; state.token = ""; state.lastId = 0;
        try { sessionStorage.removeItem(KEYS.id); sessionStorage.removeItem(KEYS.token); sessionStorage.removeItem(KEYS.last); } catch (ignore) {}
        showStartForm();
        status.textContent = "This chat session has expired. Start a new chat to continue.";
      }
    }
  }
  function startPolling() {
    stopPolling();
    if (state.id && state.token) {
      state.lastId = 0;
      saveSession();
      thread.innerHTML = '<div class="uci-chat-note">Loading your conversation…</div>';
      showConversation();
      poll();
      state.polling = window.setInterval(poll, 30000);
    }
  }
  function stopPolling() {
    if (state.polling) window.clearInterval(state.polling);
    state.polling = null;
  }
  function openChat() {
    state.open = true;
    panel.hidden = false;
    launch.setAttribute("aria-expanded", "true");
    if (state.id && state.token) startPolling();
    else showStartForm();
    var field = state.id ? replyForm.elements.message : startForm.elements.message;
    if (field) field.focus();
  }
  function closeChat() {
    state.open = false;
    panel.hidden = true;
    launch.setAttribute("aria-expanded", "false");
    stopPolling();
    launch.focus();
  }
  launch.addEventListener("click", function () {
    if (state.open) closeChat(); else openChat();
  });
  document.getElementById("uci-chat-close").addEventListener("click", closeChat);

  async function startConversation(skipGuided) {
    if (state.sending) return;
    var form = startForm;
    var payload = {
      name: form.elements.name.value.trim(),
      email: form.elements.email.value.trim(),
      message: skipGuided ? "I'd like to chat with a live agent. Please help me." : form.elements.message.value.trim(),
      service: form.elements.service.value,
      provider: form.elements.provider.value.trim(),
      channels: form.elements.channels.value.trim(),
      tv_type: form.elements.tv_type.value,
      zip: form.elements.zip.value.trim(),
      website: form.elements.website.value
    };
    if (!payload.message) return;
    var details = [];
    if (!skipGuided) {
      if (payload.service) details.push("Service interested in: " + payload.service);
      if (payload.provider) details.push("Current/considered provider: " + payload.provider);
      if (payload.channels) details.push("TV channels/packages wanted: " + payload.channels);
      if (payload.tv_type) details.push("TV type preference: " + payload.tv_type);
      if (payload.zip) details.push("Service ZIP code: " + payload.zip);
    }
    if (details.length) payload.message = details.join("\n") + "\n\nMessage: " + payload.message;
    state.sending = true;
    var button = form.querySelector("button[type=submit]");
    var liveAgentButton = document.getElementById("uci-chat-live-agent");
    button.disabled = true;
    liveAgentButton.disabled = true;
    startStatus.textContent = skipGuided ? "Connecting you to the live-agent inbox…" : "Sending…";
    try {
      var data = await request("/chat-api/start", payload);
      state.id = data.conversation_id;
      state.token = data.token;
      state.lastId = 0;
      saveSession();
      thread.innerHTML = '<div class="uci-chat-note">' + (skipGuided ? "Your request for a live agent has been sent. A team member will reply here." : "Thanks for contacting us. A team member will reply in this chat. You can leave the window open or return later in this browser tab.") + '</div>';
      appendMessage(data.message);
      showConversation();
      status.textContent = "Our team will reply here when available.";
      startPolling();
    } catch (error) {
      startStatus.textContent = error.message;
    } finally {
      state.sending = false;
      button.disabled = false;
      liveAgentButton.disabled = false;
    }
  }
  startForm.addEventListener("submit", function (event) {
    event.preventDefault();
    startConversation(false);
  });
  document.getElementById("uci-chat-live-agent").addEventListener("click", function () {
    startConversation(true);
  });
  replyForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (state.sending || !state.id || !state.token) return;
    var form = event.currentTarget;
    var message = form.elements.message.value.trim();
    if (!message) return;
    state.sending = true;
    var button = form.querySelector("button[type=submit]");
    button.disabled = true;
    status.textContent = "Sending…";
    try {
      var data = await request("/chat-api/message", { conversation_id: state.id, token: state.token, message: message });
      form.reset();
      appendMessage(data.message);
      status.textContent = "Message sent.";
    } catch (error) {
      status.textContent = error.message;
    } finally {
      state.sending = false;
      button.disabled = false;
    }
  });
  if (state.id && state.token) showConversation();
})();
