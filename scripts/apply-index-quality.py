#!/usr/bin/env python3
"""Keep near-duplicate template pages out of the index until they have local content.

The pages stay live and linked ("noindex,follow"); they are only withheld from
search and from sitemap.xml. A page becomes indexable again when it gains real
content of its own:
  * county pages: add "localResearch" to the county in data/rural-counties.json
  * city pages:   add the city slug to INDEXABLE_CITY_PAGES, e.g. "moving/georgetown"
  * rural guides: remove the slug from TEMPLATE_GUIDES once it has unique copy
Run after the page generators and before scripts/seo-audit.py.
"""
from pathlib import Path
import json
import re

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://uscableinternet.com"
CITY_SECTIONS = ("moving", "home-security", "utilities")
INDEXABLE_CITY_PAGES = set()
TEMPLATE_GUIDES = (
    "best-internet-for-rural-areas",
    "starlink-fixed-wireless-satellite-explained",
    "internet-for-working-from-home-in-the-country",
    "streaming-tv-with-rural-internet",
    "check-internet-availability-at-your-address",
)
ROBOTS_RE = re.compile(r"""<meta\b(?=[^>]*\bname=["']robots["'])[^>]*>\s*""", re.I)
ROBOTS_TAG = '<meta name="robots" content="noindex,follow">'


def held_back_paths():
    cities = json.loads((ROOT / "data/moving-cities.json").read_text(encoding="utf-8"))
    paths = {f"{section}/{city['slug']}" for section in CITY_SECTIONS for city in cities}
    paths -= INDEXABLE_CITY_PAGES
    for county in json.loads((ROOT / "data/rural-counties.json").read_text(encoding="utf-8")):
        if not county.get("localResearch"):
            slug = re.sub(r"[^a-z0-9]+", "-", county["county"].lower()).strip("-")
            paths.add(f"rural-internet/{county['state']}/{slug}-county")
    paths |= {f"rural-internet/guides/{slug}" for slug in TEMPLATE_GUIDES}
    return paths


def main():
    paths = held_back_paths()
    for path in sorted(paths):
        page = ROOT / path / "index.html"
        if not page.is_file():
            raise SystemExit(f"Expected generated page is missing: {path}/index.html")
        html = ROBOTS_RE.sub("", page.read_text(encoding="utf-8"))
        html, count = re.subn(r"</title>", "</title>" + ROBOTS_TAG, html, count=1, flags=re.I)
        if count != 1:
            raise SystemExit(f"No <title> found in {path}/index.html")
        page.write_text(html, encoding="utf-8")

    sitemap = ROOT / "sitemap.xml"
    held = {f"{SITE}/{path}/" for path in paths}
    removed = 0

    def drop(match):
        nonlocal removed
        loc = re.search(r"<loc>\s*(.*?)\s*</loc>", match.group(0), re.S)
        if loc and loc.group(1) in held:
            removed += 1
            return ""
        return match.group(0)

    xml = sitemap.read_text(encoding="utf-8")
    sitemap.write_text(re.sub(r"<url>.*?</url>\s*", drop, xml, flags=re.S), encoding="utf-8")
    print(f"Index quality: {len(paths)} template pages set to noindex,follow; {removed} removed from sitemap.xml.")


if __name__ == "__main__":
    main()
