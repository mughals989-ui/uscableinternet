#!/usr/bin/env python3
"""Normalize directory-style internal URLs to GitHub Pages' trailing-slash form."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]

def directory_routes():
    routes = set()
    for index in ROOT.rglob("index.html"):
        if any(part in {".git", "_site"} for part in index.parts):
            continue
        if index.parent != ROOT:
            routes.add("/" + index.parent.relative_to(ROOT).as_posix())
    return sorted(routes, key=len, reverse=True)

def normalize(text, routes):
    changed = 0
    for route in routes:
        pattern = re.compile(re.escape(route) + r"""(?=[?#"'<>\s)]|$)""")
        text, count = pattern.subn(route + "/", text)
        changed += count
    return text, changed

def main():
    routes = directory_routes()
    targets = sorted(
        [p for p in ROOT.rglob("*.html") if not any(part in {".git", "_site"} for part in p.parts)]
        + [ROOT / "sitemap.xml"]
    )
    changed_files = changed_urls = 0
    for path in targets:
        original = path.read_text(encoding="utf-8", errors="replace")
        updated, count = normalize(original, routes)
        if updated != original:
            path.write_text(updated, encoding="utf-8")
            changed_files += 1
            changed_urls += count
    print(f"Normalized {changed_urls} directory-style URL references across {changed_files} files; checked {len(routes)} directory routes.")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
