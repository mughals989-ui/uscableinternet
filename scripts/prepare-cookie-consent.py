#!/usr/bin/env python3
"""Prepare every static HTML route for consent-first Google Analytics loading.

This runs during the GitHub Pages build after generated clean routes are synced.
It removes legacy inline GA4 tags and places the consent manager in the head before
any page scripts. The source pages remain authored normally; the built output is
what gets published.
"""
from pathlib import Path
import re

ROOT = Path(".")
MEASUREMENT_ID = "G-ZPV8JCZYVZ"
MANAGER = '<script defer src="/cookie-consent.js?v=1"></script>'
GA_LOADER = re.compile(
    r'<script\\b[^>]*src=["\\']https://www\\.googletagmanager\\.com/gtag/js\\?id='
    + re.escape(MEASUREMENT_ID)
    + r'[^>]*>\\s*</script>',
    re.IGNORECASE,
)
SCRIPT_BLOCK = re.compile(r"<script\\b([^>]*)>([\\s\\S]*?)</script>", re.IGNORECASE)
TRACKING_SRC = re.compile(r'(/tracking\\.js\\?v=)\\d+', re.IGNORECASE)

def prepare(path: Path) -> tuple[bool, int]:
    html = path.read_text(encoding="utf-8")
    original = html
    html = GA_LOADER.sub("", html)
    removed_inline = 0
    def strip_legacy_config(match: re.Match) -> str:
        global removed_inline
        attrs, body = match.group(1), match.group(2)
        if "application/ld+json" in attrs.lower():
            return match.group(0)
        if MEASUREMENT_ID in body and re.search(r"\\bgtag\\s*\\(", body, re.IGNORECASE):
            removed_inline += 1
            return ""
        return match.group(0)
    html = SCRIPT_BLOCK.sub(strip_legacy_config, html)
    html = TRACKING_SRC.sub(r"\\g<1>3", html)
    if MANAGER not in html:
        if re.search(r"</head>", html, re.IGNORECASE):
            html = re.sub(r"</head>", MANAGER + "\\n</head>", html, count=1, flags=re.IGNORECASE)
        elif re.search(r"<body\\b", html, re.IGNORECASE):
            html = re.sub(r"(<body\\b)", MANAGER + "\\n\\1", html, count=1, flags=re.IGNORECASE)
        else:
            raise RuntimeError(f"{path}: no head/body insertion point for consent manager")
    if html != original:
        path.write_text(html, encoding="utf-8")
    return html != original, removed_inline

changed = 0
removed = 0
pages = 0
for file in ROOT.rglob("*.html"):
    if any(part in {".git", "_site", "node_modules"} for part in file.parts):
        continue
    pages += 1
    did_change, removed_count = prepare(file)
    changed += int(did_change)
    removed += removed_count

# Assert the generated site has no direct legacy GA4 loader/config and every page
# loads the consent manager exactly once before it can load the shared tracker.
failures = []
for file in ROOT.rglob("*.html"):
    if any(part in {".git", "_site", "node_modules"} for part in file.parts):
        continue
    html = file.read_text(encoding="utf-8")
    if "googletagmanager.com/gtag/js" in html or (MEASUREMENT_ID in html and re.search(r"\\bgtag\\s*\\(", html)):
        failures.append(f"{file}: legacy inline GA4 tag remains")
    if html.count(MANAGER) != 1:
        failures.append(f"{file}: expected one consent manager include, found {html.count(MANAGER)}")
if failures:
    raise SystemExit("\\n".join(failures))
print(f"Consent build preparation passed: {pages} HTML pages checked, {changed} updated, {removed} legacy inline GA4 blocks removed.")
