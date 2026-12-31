#!/usr/bin/env python3
"""Synchronize important editorial hubs to physical clean directory index routes."""
from pathlib import Path
import argparse
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
ROUTES = {
    "blog.html": "blog/index.html",
    "streaming.html": "streaming/index.html",
    "broadband-facts-label-checklist.html": "broadband-facts-label-checklist/index.html",
    "wireless.html": "wireless/index.html",
}
# Hubs whose live canonical has no trailing slash.
NO_SLASH = {"wireless"}
CANONICAL_RE = re.compile(r"""<link\b(?=[^>]*\brel=["']canonical["'])[^>]*>""", re.I)
OG_URL_RE = re.compile(r"""<meta\b(?=[^>]*\bproperty=["']og:url["'])[^>]*>""", re.I)


def clean_route_content(source: Path) -> str:
    slug = source.stem
    canonical = f"https://uscableinternet.com/{slug}" + ("" if slug in NO_SLASH else "/")
    html = source.read_text(encoding="utf-8")
    canonical_tag = f'<link rel="canonical" href="{canonical}">'
    if CANONICAL_RE.search(html):
        html = CANONICAL_RE.sub(canonical_tag, html)
    else:
        html = re.sub(r"</head>", canonical_tag + "\n</head>", html, count=1, flags=re.I)
    og_tag = f'<meta property="og:url" content="{canonical}">'
    if OG_URL_RE.search(html):
        html = OG_URL_RE.sub(og_tag, html)
    else:
        html = re.sub(r"</head>", og_tag + "\n</head>", html, count=1, flags=re.I)
    return html


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Fail if a clean route copy is missing or stale")
    args = parser.parse_args()
    errors = []
    changed = 0
    for source_name, target_name in ROUTES.items():
        source = ROOT / source_name
        target = ROOT / target_name
        if not source.is_file():
            errors.append(f"Source page not found: {source_name}")
            continue
        expected = clean_route_content(source)
        current = target.read_text(encoding="utf-8") if target.is_file() else None
        if current != expected:
            if args.check:
                errors.append(f"Out-of-sync clean directory route: {target_name}")
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(expected, encoding="utf-8")
                changed += 1
    if errors:
        print("\n".join(errors))
        return 1
    if args.check:
        print(f"Verified {len(ROUTES)} clean editorial directory routes are synchronized.")
    else:
        print(f"Synchronized {changed} of {len(ROUTES)} clean editorial directory routes.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
