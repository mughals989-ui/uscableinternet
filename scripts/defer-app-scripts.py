#!/usr/bin/env python3
"""Defer the shared app bundle so it cannot block HTML parsing."""
from html.parser import HTMLParser
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
SCRIPT_TAG = re.compile(r"<script\\b[^>]*>", re.IGNORECASE)
SRC = re.compile(r"""\\bsrc\\s*=\\s*([\\"'])(.*?)\\1""", re.IGNORECASE)

def defer_app_scripts(html):
    changed = 0
    def replace(match):
        nonlocal changed
        tag = match.group(0)
        src_match = SRC.search(tag)
        if not src_match or not re.search(r"(?:^|/)app\\.js(?:[?#]|$)", src_match.group(2), re.IGNORECASE):
            return tag
        if re.search(r"\\b(?:async|defer)\\b", tag, re.IGNORECASE):
            return tag
        changed += 1
        return re.sub(r"^<script\\b", "<script defer", tag, count=1, flags=re.IGNORECASE)
    return SCRIPT_TAG.sub(replace, html), changed

def main():
    files = sorted(p for p in ROOT.rglob("*.html") if not any(part in {".git", "_site"} for part in p.parts))
    changed_files = changed_tags = 0
    for path in files:
        original = path.read_text(encoding="utf-8", errors="replace")
        updated, count = defer_app_scripts(original)
        if updated != original:
            path.write_text(updated, encoding="utf-8")
            changed_files += 1
            changed_tags += count
    print(f"Deferred {changed_tags} shared app.js script tag(s) across {changed_files} of {len(files)} HTML files.")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
