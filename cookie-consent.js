/* USCableInternet regional analytics consent controls. */
(function () {
  if (window.uciCookieManagerReady) return;
  window.uciCookieManagerReady = true;
  var KEY = "uci_cookie_consent_v1";
  var choice = { analytics: false, savedAt: null };
  var timezone = "";
  try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
  var euLike = timezone.indexOf("Europe/") === 0;
  var saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) {}
  var hasSaved = !!(saved && (saved.version === 1 || saved.version === 2) && typeof saved.analytics === "boolean");
  choice.analytics = euLike ? (hasSaved ? saved.analytics : false) : true;
  choice.savedAt = hasSaved ? (saved.savedAt || null) : null;
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  window.uciAnalyticsGranted = choice.analytics;

  function updateConsent(analytics) {
    choice.analytics = !!analytics;
    choice.savedAt = new Date().toISOString();
    window.uciAnalyticsGranted = choice.analytics;
    try {
      localStorage.setItem(KEY, JSON.stringify({ version: 2, analytics: choice.analytics, savedAt: choice.savedAt }));
    } catch (e) {}
    window.gtag("consent", "update", {
      analytics_storage: choice.analytics ? "granted" : "denied",
      ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied"
    });
    window.dispatchEvent(new CustomEvent("uci:analytics-consent-changed"));
    renderState();
  }

  var style = document.createElement("style");
  style.textContent = '#uci-cookie-banner{position:fixed;z-index:99999;left:16px;right:16px;bottom:16px;max-width:900px;margin:auto;background:#101b2e;color:#f8fafc;border:1px solid #34445d;border-radius:16px;padding:20px;box-shadow:0 18px 60px #02061766;font:14px/1.55 system-ui,sans-serif}#uci-cookie-banner[hidden],#uci-cookie-modal[hidden]{display:none!important}.uci-cookie-title{font-size:18px;font-weight:750;margin:0 0 7px;color:#fff}.uci-cookie-copy{margin:0 0 14px;color:#d5deea}.uci-cookie-actions{display:flex;gap:9px;flex-wrap:wrap}.uci-cookie-btn{border:1px solid #718096;border-radius:9px;padding:10px 15px;font-weight:700;cursor:pointer;background:transparent;color:#fff}.uci-cookie-btn.primary{background:#75e4d5;border-color:#75e4d5;color:#092c3a}.uci-cookie-btn.secondary{background:#fff;color:#132238}#uci-cookie-modal{position:fixed;inset:0;z-index:100000;background:#020617aa;display:grid;place-items:center;padding:18px;font:14px/1.5 system-ui,sans-serif}#uci-cookie-modal[hidden]{display:none!important}.uci-cookie-panel{width:min(100%,520px);max-height:90vh;overflow:auto;background:#fff;color:#142033;border-radius:16px;padding:24px}.uci-cookie-panel h2{margin:0 0 8px;font-size:22px}.uci-cookie-panel p{color:#526174}.uci-cookie-footer{display:flex;justify-content:flex-end;gap:9px;flex-wrap:wrap;margin-top:18px}.uci-cookie-settings-link{display:inline-block;margin:8px 12px 0 0;padding:0;border:0;background:none;color:inherit;text-decoration:underline;font:inherit;cursor:pointer}@media(max-width:600px){#uci-cookie-banner{left:10px;right:10px;bottom:10px;padding:16px}.uci-cookie-actions .uci-cookie-btn{flex:1 1 100%}}';
  document.head.appendChild(style);

  var banner = document.createElement("section");
  banner.id = "uci-cookie-banner";
  banner.setAttribute("role", "region");
  banner.setAttribute("aria-label", "Cookie choices");
  banner.hidden = !euLike || hasSaved;
  banner.innerHTML = '<p class="uci-cookie-title">Your analytics privacy choice</p><p class="uci-cookie-copy">We use Google Analytics to understand how visitors use this site. You can accept or decline analytics cookies. Necessary site storage remains active. Read our <a href="/privacy" style="color:#8eece0">Privacy Policy</a>.</p><div class="uci-cookie-actions"><button class="uci-cookie-btn primary" type="button" data-cookie="accept">Accept analytics</button><button class="uci-cookie-btn secondary" type="button" data-cookie="decline">Decline analytics</button><button class="uci-cookie-btn" type="button" data-cookie="settings">Cookie settings</button></div>';
  if (euLike && document.body) document.body.appendChild(banner);

  var modal = document.createElement("div");
  modal.id = "uci-cookie-modal";
  modal.hidden = true;
  modal.innerHTML = '<div class="uci-cookie-panel" role="dialog" aria-modal="true" aria-labelledby="uci-cookie-heading"><h2 id="uci-cookie-heading" tabindex="-1">Cookie settings</h2><p>Choose whether Google Analytics may use analytics storage. Advertising storage remains disabled.</p><div class="uci-cookie-footer"><button type="button" class="uci-cookie-btn" data-cookie="cancel">Cancel</button><button type="button" class="uci-cookie-btn secondary" data-cookie="decline">Decline</button><button type="button" class="uci-cookie-btn primary" data-cookie="accept">Accept</button></div></div>';
  if (euLike && document.body) document.body.appendChild(modal);

  function renderState() { banner.hidden = !euLike || !!choice.savedAt; modal.hidden = true; }
  function openSettings() { modal.hidden = false; var h = document.getElementById("uci-cookie-heading"); if (h) h.focus(); }
  document.addEventListener("click", function (event) {
    var button = event.target && event.target.closest ? event.target.closest("[data-cookie],.uci-cookie-settings-link") : null;
    if (!button) return;
    if (button.classList.contains("uci-cookie-settings-link")) { event.preventDefault(); openSettings(); return; }
    var action = button.getAttribute("data-cookie");
    if (action === "accept") updateConsent(true);
    else if (action === "decline") updateConsent(false);
    else if (action === "settings") openSettings();
    else if (action === "cancel") modal.hidden = true;
  });
  if (euLike) {
    var footer = document.querySelector("footer");
    if (footer && !footer.querySelector(".uci-cookie-settings-link")) {
      var link = document.createElement("button");
      link.type = "button"; link.className = "uci-cookie-settings-link";
      link.textContent = "Cookie Settings"; footer.appendChild(link);
    }
  }
  renderState();
})();
