#!/usr/bin/env python3
"""Static regression checks for USCableInternet GA4 and CRM event instrumentation."""
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
EXPECTED_MEASUREMENT_ID = "G-ZPV8JCZYVZ"
LEGACY_MEASUREMENT_ID = "G-5VCZGZE76Q"
EXPECTED_REGIONS = {
    "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR",
    "HU", "IS", "IE", "IT", "LV", "LI", "LT", "LU", "MT", "NL", "NO", "PL",
    "PT", "RO", "SK", "SI", "ES", "SE", "GB", "CH",
}


def fail(message: str) -> None:
    print(f"Analytics audit error: {message}", file=sys.stderr)
    raise SystemExit(1)


def read_required(path: str) -> str:
    file = ROOT / path
    if not file.is_file():
        fail(f"required file is missing: {path}")
    return file.read_text(encoding="utf-8", errors="replace")


consent = read_required("scripts/prepare-cookie-consent.py")
tracking = read_required("tracking.js")
checker = read_required("address-checker.js")
crm = read_required("crm-tracking.js")
collector = read_required("cloudflare/uscableinternet-collector/collector.js")

CRM_EVENT_TYPES = {
    "address_check_home_submit", "address_check_submit", "address_check_results",
    "address_check_error", "provider_click", "phone_click", "email_click",
    "address_checker_click",
}

bootstrap_match = re.search(r'BOOTSTRAP\s*=\s*r?"""([\s\S]*?)"""', consent)
if not bootstrap_match:
    fail("could not locate the generated analytics bootstrap")
bootstrap = bootstrap_match.group(1)

if EXPECTED_MEASUREMENT_ID not in bootstrap:
    fail(f"analytics bootstrap must use {EXPECTED_MEASUREMENT_ID}")
if LEGACY_MEASUREMENT_ID in bootstrap:
    fail("legacy GA4 measurement ID must not be restored")

regional_default = re.search(
    r'analytics_storage:\s*"denied"[\s\S]*?region:\s*\[([^\]]+)\]',
    bootstrap,
)
if not regional_default:
    fail("EEA/UK/Switzerland analytics_storage denied default is missing")
actual_regions = set(re.findall(r'"([A-Z]{2})"', regional_default.group(1)))
if not EXPECTED_REGIONS.issubset(actual_regions):
    fail(f"regional consent list is incomplete: {sorted(EXPECTED_REGIONS - actual_regions)}")
if not re.search(r'analytics_storage:\s*"granted"', bootstrap):
    fail("global analytics_storage granted default is missing")

if bootstrap.count('window.gtag("js", new Date());') != 1:
    fail("GA4 js initialization must be queued exactly once in the consent bootstrap")
if bootstrap.count('window.gtag("config", id);') != 1:
    fail("GA4 config must be queued exactly once in the consent bootstrap")
if bootstrap.index('window.gtag("js", new Date());') > bootstrap.index("function loadGoogleAnalytics()"):
    fail("GA4 js initialization must be queued before the delayed library loader")
if bootstrap.index('window.gtag("config", id);') > bootstrap.index("function loadGoogleAnalytics()"):
    fail("GA4 config must be queued before the delayed library loader")
if 'window.gtag("js"' in tracking or "dataLayer.some" in tracking:
    fail("shared tracking must not duplicate or scan the GA4 bootstrap queue")
if 'TRACKING_SRC.sub(r"\\g<1>6"' not in consent:
    fail("shared tracking URL must be cache-busted to version 6")

required_tracking_events = {
    "address_check_start": 'send("address_check_start"',
    "provider_click": 'send("provider_click"',
    "phone_click": 'send("phone_click"',
    "email_click": 'send("email_click"',
}
for event, marker in required_tracking_events.items():
    if marker not in tracking:
        fail(f"tracking.js is missing {event}")

required_checker_events = {
    "address_check_submit": 'trackUciEvent("address_check_submit"',
    "address_check_results": 'trackUciEvent("address_check_results"',
}
for event, marker in required_checker_events.items():
    if marker not in checker:
        fail(f"address-checker.js is missing {event}")

for event in ("address_check_submit", "address_check_results"):
    match = re.search(
        rf'trackUciEvent\("{event}",\s*\{{([^}}]*)\}}\)',
        checker,
    )
    if not match:
        fail(f"could not inspect {event} event parameters")
    if re.search(r'\b(?:value|address|query)\s*:', match.group(1)):
        fail(f"{event} must not send raw address or query values")

if 'credentials: "omit"' not in crm or 'text/plain;charset=UTF-8' not in crm:
    fail("CRM beacon must omit credentials and use a simple text/plain CORS request")
if 'collect.uscableinternet.com/status' not in crm or 'status.allowed !== true' not in crm:
    fail("CRM browser loader must fail closed on the country-status endpoint")
if "sessionStorage.getItem" not in crm or crm.index('status.allowed !== true') > crm.index("sessionStorage.getItem"):
    fail("CRM session storage must not be accessed before country permission is confirmed")
if 'country!=="XX"' not in collector:
    fail("collector must reject Cloudflare's unknown-country code XX")
if "request.cf&&request.cf.country" not in collector or "Collection unavailable" not in collector:
    fail("collector must independently block restricted and unknown countries")
if 'u.pathname==="/status"' not in collector or "RESTRICTED" not in collector:
    fail("collector status endpoint or restricted-country list is missing")
if 'cache-control":"no-store' not in collector:
    fail("collector responses must not be cached")

if "collection_quota_exceeded" not in collector or "status:503,headers:{...cors" not in collector:
    fail("collector D1 quota failures must return a CORS-safe 503 response")
if "240000" not in crm:
    fail("CRM heartbeat must use the reduced four-minute interval")

dashboard = read_required("admin/stats/index.html")
if "window.setInterval(load,900000)" not in dashboard:
    fail("CRM analytics dashboard polling must remain at the reduced 15-minute interval")

visitor_indexes = read_required("cloudflare/migrations/0006_visitor_analytics_read_indexes.sql")
for index_name in (
    "idx_visitor_sessions_last_seen",
    "idx_visitor_sessions_first_seen",
    "idx_visitor_events_pageview_cover",
    "idx_visitor_events_session_lookup",
    "idx_visitor_events_recent_cover",
):
    if index_name not in visitor_indexes:
        fail(f"visitor analytics read-optimization migration is missing {index_name}")

for event in CRM_EVENT_TYPES:
    if f'"{event}"' not in crm:
        fail(f"CRM browser beacon is missing {event}")
    if f'"{event}"' not in collector:
        fail(f"Cloudflare collector does not accept {event}")

html_files = [
    path for path in ROOT.rglob("*.html")
    if not any(part in {".git", "_site", "node_modules"} for part in path.parts)
]
for path in html_files:
    html = path.read_text(encoding="utf-8", errors="replace")
    if html.count('id="uci-analytics-bootstrap"') != 1:
        fail(f"{path.relative_to(ROOT)} must contain exactly one analytics bootstrap")
    if EXPECTED_MEASUREMENT_ID not in html:
        fail(f"{path.relative_to(ROOT)} does not contain the expected GA4 ID")
    if LEGACY_MEASUREMENT_ID in html:
        fail(f"{path.relative_to(ROOT)} contains the legacy GA4 ID")

print(
    "Analytics audit passed: GA4 events, regional consent defaults, "
    f"country-gated CRM privacy and {len(html_files)} HTML bootstraps verified."
)
