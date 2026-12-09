#!/usr/bin/env python3
"""Prepare static routes with region-based Google Consent Mode v2 defaults."""
from pathlib import Path
import re

ROOT = Path(".")
TRACKING_SRC = re.compile(r'(/tracking\.js\?v=)\d+', re.IGNORECASE)
MANAGER = '<script defer src="/cookie-consent.js?v=2"></script>'
BOOTSTRAP = r"""<script id="uci-consent-bootstrap">
(function () {
  var id = "G-ZPV8JCZYVZ";
  var regions = ["AT","BE","BG","HR","CY","CZ","DK","EE","FI","FR","DE","GR","HU","IS","IE","IT","LV","LI","LT","LU","MT","NL","NO","PL","PT","RO","SK","SI","ES","SE","GB","CH"];
  var timezone = "";
  try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
  var europeanTimezone = timezone.indexOf("Europe/") === 0;
  var saved = null;
  try { saved = JSON.parse(localStorage.getItem("uci_cookie_consent_v1") || "null"); } catch (e) {}
  var hasSaved = europeanTimezone && saved && (saved.version === 1 || saved.version === 2) && typeof saved.analytics === "boolean";
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  window.gtag("consent", "default", {
    analytics_storage: "denied", ad_storage: "denied",
    ad_user_data: "denied", ad_personalization: "denied", region: regions
  });
  window.gtag("consent", "default", {
    analytics_storage: "granted", ad_storage: "denied",
    ad_user_data: "denied", ad_personalization: "denied"
  });
  window.uciAnalyticsGranted = europeanTimezone ? !!(hasSaved && saved.analytics === true) : true;
  if (hasSaved) window.gtag("consent", "update", {
    analytics_storage: saved.analytics ? "granted" : "denied",
    ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied"
  });
  function loadGoogleAnalytics() {
    if (window.__uciGaLoaderStarted) return;
    window.__uciGaLoaderStarted = true;
    window.gtag("js", new Date());
    window.gtag("config", id);
    var loader = document.createElement("script");
    loader.async = true;
    loader.src = "https://www.googletagmanager.com/gtag/js?id=" + id;
    document.head.appendChild(loader);
  }
  function scheduleGoogleAnalytics() {
    // Wait until the page is idle after the initial interaction window; queued gtag events are sent when GA4 loads.
    window.setTimeout(function () {
      if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(loadGoogleAnalytics, { timeout: 5000 });
      } else {
        window.setTimeout(loadGoogleAnalytics, 1000);
      }
    }, 8000);
  }
  if (document.readyState === "complete") scheduleGoogleAnalytics();
  else window.addEventListener("load", scheduleGoogleAnalytics, { once: true });
})();
</script>"""

def prepare(path: Path) -> tuple[bool, int]:
    html = path.read_text(encoding="utf-8")
    original = html
    html = re.sub(r'<script\b[^>]*src=["\'][^"\']*googletagmanager\.com/gtag/js[^"\']*["\'][^>]*>\s*</script>', "", html, flags=re.IGNORECASE)
    html = re.sub(r'<script\b[^>]*id=["\']uci-consent-bootstrap["\'][^>]*>[\s\S]*?</script>', "", html, flags=re.IGNORECASE)
    html = re.sub(r'<script\b[^>]*src=["\']/cookie-consent\.js[^"\']*["\'][^>]*>\s*</script>', "", html, flags=re.IGNORECASE)
    removed_inline = 0
    def strip_legacy_config(match: re.Match) -> str:
        nonlocal removed_inline
        attrs, body = match.group(1), match.group(2)
        if "application/ld+json" in attrs.lower():
            return match.group(0)
        if re.search(r'\bgtag\s*\(\s*[\'"]config[\'"]', body, re.IGNORECASE):
            removed_inline += 1
            return ""
        return match.group(0)
    html = re.sub(r"<script\b([^>]*)>([\s\S]*?)</script>", strip_legacy_config, html, flags=re.IGNORECASE)
    html = TRACKING_SRC.sub(r"\g<1>4", html)
    if re.search(r"</head>", html, re.IGNORECASE):
        html = re.sub(r"</head>", BOOTSTRAP + "\n" + MANAGER + "\n</head>", html, count=1, flags=re.IGNORECASE)
    elif re.search(r"<body\b", html, re.IGNORECASE):
        html = re.sub(r"(<body\b)", BOOTSTRAP + "\n" + MANAGER + "\n\1", html, count=1, flags=re.IGNORECASE)
    else:
        raise RuntimeError(f"{path}: no head/body insertion point")
    # Normalize editorial caption contrast and ensure all pages use the existing favicon.
    html = html.replace("color:#64748b", "color:#5f6b7a")
    if not re.search(r"<link\b[^>]*rel=['\"](?:icon|shortcut icon)['\"]", html, re.IGNORECASE):
        html = re.sub(r"</head>", '  <link rel="icon" href="/favicon.svg" type="image/svg+xml">\n</head>', html, count=1, flags=re.IGNORECASE)
    def optimize_provider_logo(match: re.Match) -> str:
        tag = match.group(0)
        if re.search(r"\bclass=['\"][^'\"]*provider-logo", tag, re.IGNORECASE) and not re.search(r"\bloading=", tag, re.IGNORECASE):
            return tag[:-1] + ' loading="lazy" decoding="async">'
        return tag
    html = re.sub(r"<img\b[^>]*>", optimize_provider_logo, html, flags=re.IGNORECASE)
    if html != original:
        path.write_text(html, encoding="utf-8")
    return html != original, removed_inline

changed = removed = pages = 0
for file in ROOT.rglob("*.html"):
    if any(part in {".git", "_site", "node_modules"} for part in file.parts):
        continue
    pages += 1
    did_change, count = prepare(file)
    changed += int(did_change)
    removed += count

failures = []
for file in ROOT.rglob("*.html"):
    if any(part in {".git", "_site", "node_modules"} for part in file.parts):
        continue
    html = file.read_text(encoding="utf-8")
    if html.count('id="uci-consent-bootstrap"') != 1:
        failures.append(f"{file}: expected exactly one Consent Mode bootstrap")
    if html.count(MANAGER) != 1:
        failures.append(f"{file}: expected exactly one cookie manager include")
if failures:
    raise SystemExit("\n".join(failures))
print(f"Regional consent preparation passed: {pages} HTML pages checked, {changed} updated, {removed} legacy GA4 blocks removed.")
