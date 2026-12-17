#!/usr/bin/env python3
"""Normalize footer section headings without changing their visual presentation."""
from html.parser import HTMLParser
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]

class FooterHeadingNormalizer(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.in_footer = 0
        self.changed = 0
    def handle_starttag(self, tag, attrs):
        if tag.lower() == "footer":
            self.in_footer += 1
    def handle_endtag(self, tag):
        if tag.lower() == "footer" and self.in_footer:
            self.in_footer -= 1

def normalize(html):
    output = []
    in_footer = False
    changed = 0
    token_re = re.compile(r"(<footer\\b[^>]*>|</footer\\s*>|<h4\\b[^>]*>|</h4\\s*>)", re.I)
    pos = 0
    for match in token_re.finditer(html):
        output.append(html[pos:match.start()])
        token = match.group(0)
        low = token.lower()
        if low.startswith("<footer"):
            in_footer = True
            output.append(token)
        elif low.startswith("</footer"):
            in_footer = False
            output.append(token)
        elif in_footer and low.startswith("<h4"):
            output.append('<h2 class="footer-heading">')
            changed += 1
        elif in_footer and low.startswith("</h4"):
            output.append("</h2>")
            changed += 1
        else:
            output.append(token)
        pos = match.end()
    output.append(html[pos:])
    return "".join(output), changed

def main():
    files = sorted(p for p in ROOT.rglob("*.html") if not any(x in {".git", "_site"} for x in p.parts))
    changed_files = 0
    changed_tags = 0
    for path in files:
        original = path.read_text(encoding="utf-8", errors="replace")
        updated, count = normalize(original)
        if updated != original:
            path.write_text(updated, encoding="utf-8")
            changed_files += 1
            changed_tags += count
    print(f"Normalized {changed_tags} footer heading tags across {changed_files} of {len(files)} HTML files.")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
