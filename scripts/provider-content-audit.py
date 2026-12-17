#!/usr/bin/env python3
"""Regression checks for high-risk provider copy, official destinations and user constraints."""
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]


def fail(message: str) -> None:
    print(f"Provider content audit error: {message}", file=sys.stderr)
    raise SystemExit(1)


def read(path: str) -> str:
    file = ROOT / path
    if not file.is_file():
        fail(f"required file is missing: {path}")
    return file.read_text(encoding="utf-8", errors="replace")


def card_block(html: str, heading: str, label: str) -> str:
    marker = f"<h3>{heading}</h3>"
    pos = html.find(marker)
    if pos < 0:
        fail(f"{label} provider card heading is missing")
    start = html.rfind("<article", 0, pos)
    end = html.find("</article>", pos)
    if start < 0 or end < 0:
        fail(f"{label} provider card could not be isolated")
    return html[start:end + len("</article>")]


home = read("index.html")
wireless = read("wireless/index.html")
streaming = read("streaming.html")
renderer = read("availability-renderer.js")

for outdated in (
    "Most providers offer a trial or easy return window.",
    "Many providers offer a trial window.",
):
    if outdated in home:
        fail("homepage contains an unqualified provider trial claim")

for outdated in (
    "plug in the gateway, no installer needed",
    "flat monthly price, equipment usually included",
    "No annual contract</strong> on the main plans",
):
    if outdated in wireless:
        fail(f"wireless guide contains an overgeneralized claim: {outdated}")

geolinks = card_block(wireless, "GeoLinks", "GeoLinks")
if "Spectrum primarily delivers" in geolinks:
    fail("GeoLinks card contains Spectrum copy")
if "GeoLinks provides fixed-wireless broadband" not in geolinks:
    fail("GeoLinks card is missing its provider-specific description")

cspire = card_block(wireless, "C Spire 5G Home Internet", "C Spire 5G")
if "C Spire offers fiber" in cspire or "C Spire Fiber" in cspire:
    fail("C Spire 5G card contains C Spire Fiber copy")
if "C Spire 5G Home Internet is a fixed-wireless broadband service" not in cspire:
    fail("C Spire 5G card is missing its provider-specific description")

att = card_block(wireless, "AT&amp;T Internet Air", "AT&T Internet Air")
if 'href="https://www.att.com/internet/internet-air/"' not in att:
    fail("AT&T Internet Air card does not use its official product destination")
if 'href="https://www.att.com/wireless/"' in wireless:
    fail("AT&T Internet Air is linked to the generic wireless landing page")

if re.search(r"\bTubi\b", streaming, re.IGNORECASE):
    fail("Tubi must remain excluded from the streaming directory")
if not re.search(r"\bsports\b", streaming, re.IGNORECASE):
    fail("streaming directory is missing sports coverage")

if "DIRECTV" not in renderer or "DISH" not in renderer:
    fail("address-checker Cable filter must retain DIRECTV and DISH TV options")

print("Provider content audit passed: GeoLinks, C Spire 5G, AT&T Internet Air, trial wording, streaming exclusions and DIRECTV/DISH checks.")
