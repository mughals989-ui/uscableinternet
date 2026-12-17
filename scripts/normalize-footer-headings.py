#!/usr/bin/env python3
"""Normalize footer section headings without changing their visual presentation."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
TOKEN_RE = re.compile(
    r"(<footer\\b[^>]*>|</footer\\s*>|<h4\\b[^>]*>|<h2\\b[^>]*>|</h4\\s*>)",
    re.I,
)
CLASS_RE = re.compile(r"""\\bclass\\s*=\\s*(["'])(.*?)\\1""", re.I)

def footer_heading_tag(tag):
    """Return an H2 tag carrying the footer-heading class, preserving other classes."""
    match = CLASS_RE.search(tag)
    if match:
        classes = match.group(2).split()
        if "footer-heading" not in classes:
            classes.append("footer-heading")
        return tag[:match.start(2)] + " ".join(classes) + tag[match.end(2):]
    return tag[:-1] + ' class="footer-heading">'

def normalize(html):
    output = []
    in_footer = False
    changed = 0
    pos = 0
    for match in TOKEN_RE.finditer(html):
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
            output.append(footer_heading_tag(re.sub(r"^<h4", "<h2", token, flags=re.I)))
            changed += 1
        elif in_footer and low.startswith("<h2"):
            normalized = footer_heading_tag(token)
            output.append(normalized)
            changed += normalized != token
        elif in_footer and low.startswith("</h4"):
            output.append("</h2>")
            changed += 1
        else:
            output.append(token)
        pos = match.end()
    output.append(html[pos:])
    return "".join(output), changed

def main():
    files = sorted(
        path for path in ROOT.rglob("*.html")
        if not any(part in {".git", "_site"} for part in path.parts)
    )
    changed_files = 0
    changed_tags = 0
    for path in files:
        original = path.read_text(encoding="utf-8", errors="replace")
        updated, count = normalize(original)
        if updated != original:
            path.write_text(updated, encoding="utf-8")
            changed_files += 1
            changed_tags += count
    print(
        f"Normalized {changed_tags} footer heading tags across "
        f"{changed_files} of {len(files)} HTML files."
    )
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
