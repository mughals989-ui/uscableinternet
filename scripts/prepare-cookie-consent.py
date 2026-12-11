#!/usr/bin/env python3
"""Prepare static routes with deferred GA4 loading without a cookie banner."""
from pathlib import Path
import re

ROOT = Path(".")
TRACKING_SRC = re.compile(r'(/tracking\.js\?v=)\d+', re.IGNORECASE)
APP_SRC = re.compile(r'(/app\.js\?v=)\d+', re.IGNORECASE)
REGIONAL_CONSENT_CODES = (
    "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR",
    "HU", "IS", "IE", "IT", "LV", "LI", "LT", "LU", "MT", "NL", "NO", "PL",
    "PT", "RO", "SK", "SI", "ES", "SE", "GB", "CH",
)
REGIONAL_CONSENT_MARKER = "region: [" + ",".join(f'"{code}"' for code in REGIONAL_CONSENT_CODES) + "]"

BOOTSTRAP = r"""<script id="uci-analytics-bootstrap">
(function () {
  var id = "G-ZPV8JCZYVZ";
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  // Advanced Consent Mode: deny analytics storage in the EEA, UK and Switzerland.
  // Google applies this regional default to matching visitors, then uses the
  // global default below for visitors in all other regions.
  window.gtag("consent", "default", {
    analytics_storage: "denied", ad_storage: "denied",
    ad_user_data: "denied", ad_personalization: "denied",
    region: ["AT","BE","BG","HR","CY","CZ","DK","EE","FI","FR","DE","GR","HU","IS","IE","IT","LV","LI","LT","LU","MT","NL","NO","PL","PT","RO","SK","SI","ES","SE","GB","CH"]
  });
  window.gtag("consent", "default", {
    analytics_storage: "granted", ad_storage: "denied",
    ad_user_data: "denied", ad_personalization: "denied"
  });
  window.uciAnalyticsGranted = true;
  // Queue GA4 initialization before interaction events; only the library download is delayed.
  window.gtag("js", new Date());
  window.gtag("config", id);
  function loadGoogleAnalytics() {
    if (window.__uciGaLoaderStarted) return;
    window.__uciGaLoaderStarted = true;
    var loader = document.createElement("script");
    loader.async = true;
    loader.src = "https://www.googletagmanager.com/gtag/js?id=" + id;
    document.head.appendChild(loader);
  }
  function scheduleGoogleAnalytics() {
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
    html = re.sub(r'<script\b[^>]*id=["\']uci-analytics-bootstrap["\'][^>]*>[\s\S]*?</script>', "", html, flags=re.IGNORECASE)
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
    html = TRACKING_SRC.sub(r"\g<1>6", html)
    html = APP_SRC.sub(r"\g<1>27", html)
    if re.search(r"</head>", html, re.IGNORECASE):
        html = re.sub(r"</head>", BOOTSTRAP + "\n</head>", html, count=1, flags=re.IGNORECASE)
    elif re.search(r"<body\b", html, re.IGNORECASE):
        html = re.sub(r"(<body\b)", BOOTSTRAP + "\n\1", html, count=1, flags=re.IGNORECASE)
    else:
        raise RuntimeError(f"{path}: no head/body insertion point")
    # Normalize editorial caption contrast and ensure all pages use the existing favicon.
    html = html.replace("color:#64748b", "color:#5f6b7a")
    if not re.search(r"<link\b[^>]*rel=['\"](?:icon|shortcut icon)['\"]", html, re.IGNORECASE):
        html = re.sub(r"</head>", '  <link rel="icon" href="/favicon.svg" type="image/svg+xml">\n</head>', html, count=1, flags=re.IGNORECASE)
    def optimize_provider_logo(match: re.Match) -> str:
        tag = match.group(0)
        if not re.search(r"\bclass=['\"][^'\"]*\bprovider-logo\b", tag, re.IGNORECASE):
            return tag
        # Provider marks are small UI assets, not LCP content. Keep them lazy
        # across every generated page, including legacy copies with eager hints.
        if re.search(r"\bloading=['\"][^'\"]*['\"]", tag, re.IGNORECASE):
            tag = re.sub(r"\bloading=['\"][^'\"]*['\"]", 'loading="lazy"', tag, count=1, flags=re.IGNORECASE)
        else:
            tag = tag[:-1] + ' loading="lazy">'
        if re.search(r"\bdecoding=['\"][^'\"]*['\"]", tag, re.IGNORECASE):
            tag = re.sub(r"\bdecoding=['\"][^'\"]*['\"]", 'decoding="async"', tag, count=1, flags=re.IGNORECASE)
        else:
            tag = tag[:-1] + ' decoding="async">'
        tag = re.sub(r"\s+fetchpriority=['\"][^'\"]*['\"]", "", tag, flags=re.IGNORECASE)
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
    if html.count('id="uci-analytics-bootstrap"') != 1:
        failures.append(f"{file}: expected exactly one analytics bootstrap")
    if "cookie-consent.js" in html or "uci-cookie-banner" in html:
        failures.append(f"{file}: cookie banner code must not be present")
    for image_tag in re.findall(r'<img\b[^>]*>', html, flags=re.IGNORECASE):
        if re.search(r'\bclass\s*=\s*["\'][^"\']*\bprovider-logo\b', image_tag, re.IGNORECASE):
            loading = re.search(r'\bloading\s*=\s*["\']([^"\']+)["\']', image_tag, re.IGNORECASE)
            priority = re.search(r'\bfetchpriority\s*=\s*["\']([^"\']+)["\']', image_tag, re.IGNORECASE)
            if not loading or loading.group(1).lower() != "lazy" or priority:
                failures.append(f"{file}: provider logos must be lazy-loaded without fetchpriority")
    if REGIONAL_CONSENT_MARKER not in html or 'analytics_storage: "granted"' not in html:
        failures.append(f"{file}: missing EEA/UK/CH regional consent defaults or global default")
if failures:
    raise SystemExit("\n".join(failures))
print(f"Analytics preparation passed: {pages} HTML pages checked, {changed} updated, {removed} legacy GA4 blocks removed.")
