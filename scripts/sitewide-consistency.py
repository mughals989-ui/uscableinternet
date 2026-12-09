#!/usr/bin/env python3
"""Apply the approved shared navigation, footer, disclosure, and clean URLs to every HTML page."""
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit
import posixpath
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
DISCLOSURE = (
    "We link directly to official provider websites and do not currently participate in "
    "affiliate programs. Calls to 888-630-3881, including certain DIRECTV inquiries, may be handled "
    "by an authorized DIRECTV dealer, and compensation may be received for qualifying sales."
)
BANNER = '<div class="disc">' + DISCLOSURE + ' <a href="/affiliate-disclosure">Affiliate disclosure</a></div>'
HEADER = """<header><div class="w bar"><a class="logo" href="/">US Cable Internet</a>
<nav aria-label="Main navigation"><a href="/internet">Internet</a><a href="/fiber">Fiber</a><a href="/tv">TV</a><a href="/wireless">5G Wireless</a><a href="/check-address">Check Address</a><a href="/states">By State</a><a href="/guides">Guides</a><a href="/blog">Blog</a><a href="/about">About</a><a href="/contact">Contact</a><a class="nav-call" href="tel:8886303881">Call</a></nav></div></header>"""
FOOTER = """<footer><div class="w"><div class="cols">
<div><h4>Compare</h4><a href="/internet">Internet Plans</a><a href="/fiber">Fiber Internet</a><a href="/tv">TV Packages</a><a href="/wireless">5G Home Internet</a></div>
<div><h4>Tools</h4><a href="/check-address">Check Address</a><a href="/states">Internet by State</a><a href="/guides">Guides</a><a href="/blog">Blog</a></div>
<div><h4>Company</h4><a href="/about">About Us</a><a href="/about#methodology">Methodology</a><a href="/contact">Contact Us</a><a href="tel:8886303881">Call 888-630-3881</a></div>
<div><h4>Legal</h4><a href="/privacy">Privacy Policy</a><a href="/terms">Terms of Use</a><a href="/affiliate-disclosure">Affiliate Disclosure</a><a href="/privacy#do-not-sell">Do Not Sell My Info</a></div>
</div><p style="margin-top:24px">© 2026 USCableInternet.com. Independent comparison resource. """ + DISCLOSURE + """ <a href="tel:8886303881">888-630-3881</a></p></div></footer>"""
TRACKING = '<script defer src="/tracking.js?v=1"></script>'

def set_one(html, pattern, replacement):
    matches = list(re.finditer(pattern, html, flags=re.I))
    if not matches:
        return html, False
    first = matches[0]
    updated = html[:first.start()] + replacement + html[first.end():]
    for match in reversed(matches[1:]):
        updated = updated[:match.start()] + updated[match.end():]
    return updated, True

def clean_href(match, page):
    quote, href = match.group(1), match.group(2)
    parts = urlsplit(href)
    host = (parts.hostname or "").lower()
    absolute_internal = bool(parts.netloc) and host in {"uscableinternet.com", "www.uscableinternet.com"}
    if (parts.scheme or parts.netloc) and not absolute_internal:
        return match.group(0)
    if not parts.path.lower().endswith(".html"):
        return match.group(0)
    if parts.path.startswith("/"):
        absolute = posixpath.normpath(parts.path)
    else:
        parent = "/" + page.parent.as_posix() if page.parent != Path(".") else "/"
        absolute = posixpath.normpath(posixpath.join(parent, parts.path))
    clean = absolute[:-5]
    if clean == "/index":
        clean = "/"
    elif clean == "/att-fiber-plans":
        clean = "/fiber"
    elif clean == "/xfinity-internet-plans":
        clean = "/internet"
    elif clean.endswith("/index"):
        clean = clean[:-6] or "/"
    new_href = urlunsplit((parts.scheme if absolute_internal else "", parts.netloc if absolute_internal else "", clean, parts.query, parts.fragment))
    return f"href={quote}{new_href}{quote}"

def normalize_body_disclosures(html):
    """Keep secondary disclosure paragraphs consistent while preserving useful context after the disclosure link."""
    def replace_disclosure(match):
        opening, inner = match.group(1), match.group(2)
        link = re.search(
            r'<a\b(?=[^>]*href=["\']/affiliate-disclosure(?:[?#][^"\']*)?["\'])[^>]*>[\s\S]*?</a>',
            inner, flags=re.I
        )
        suffix = inner[link.start():] if link else '<a href="/affiliate-disclosure">Affiliate disclosure</a>'
        return opening + DISCLOSURE + " " + suffix + "</p>"

    html = re.sub(
        r'(<p\b(?=[^>]*\bclass\s*=\s*["\'][^"\']*\bdisclosure\b[^"\']*["\'])[^>]*>)([\s\S]*?)</p>',
        replace_disclosure, html, flags=re.I
    )
    html = re.sub(
        r'<p\b(?=[^>]*\bclass\s*=\s*["\'][^"\']*\bmeta\b[^"\']*["\'])[^>]*>\s*Disclosure:[\s\S]*?</p>',
        '<p class="meta">Disclosure: ' + DISCLOSURE + '</p>',
        html, flags=re.I
    )
    return html

def main():
    pages = sorted(p for p in ROOT.rglob("*.html") if not any(x in {".git", "_site"} for x in p.parts))
    changed = 0
    errors = []
    for path in pages:
        original = path.read_text(encoding="utf-8")
        updated = re.sub(
            r'<script\b(?=[^>]*\bsrc\s*=\s*["\'][^"\']*(?:skimresources\.com|skimlinks)[^"\']*["\'])[^>]*>\s*</script\s*>',
            "", original, flags=re.I
        )
        updated = re.sub(r'<meta\b[^>]*(?:skimlinks|skimresources)[^>]*>', "", updated, flags=re.I)
        updated, has_banner = set_one(
            updated,
            r'<div\b(?=[^>]*\bclass\s*=\s*["\'][^"\']*\bdisc\b[^"\']*["\'])[^>]*>[\s\S]*?</div>',
            BANNER
        )
        if not has_banner:
            body = re.search(r"<body\b[^>]*>", updated, flags=re.I)
            if not body:
                errors.append(f"{path.relative_to(ROOT)}: missing body for disclosure banner")
                continue
            updated = updated[:body.end()] + "\n" + BANNER + updated[body.end():]
        updated = normalize_body_disclosures(updated)
        updated, has_header = set_one(updated, r"<header\b[^>]*>[\s\S]*?</header>", HEADER)
        if not has_header:
            body = re.search(r"<body\b[^>]*>", updated, flags=re.I)
            if not body:
                errors.append(f"{path.relative_to(ROOT)}: missing body for shared header")
                continue
            banner_end = updated.find("</div>", body.end())
            insertion = banner_end + 6 if banner_end >= 0 else body.end()
            updated = updated[:insertion] + "\n" + HEADER + updated[insertion:]
        updated, has_footer = set_one(updated, r"<footer\b[^>]*>[\s\S]*?</footer>", FOOTER)
        if not has_footer:
            body_end = re.search(r"</body\s*>", updated, flags=re.I)
            if not body_end:
                errors.append(f"{path.relative_to(ROOT)}: missing body close for shared footer")
                continue
            updated = updated[:body_end.start()] + FOOTER + "\n" + updated[body_end.start():]
        updated = re.sub(r'<script\b[^>]*src=["\']/tracking\.js(?:\?[^"\']*)?["\'][^>]*>\s*</script\s*>', "", updated, flags=re.I)
        body_end = re.search(r"</body\s*>", updated, flags=re.I)
        if not body_end:
            errors.append(f"{path.relative_to(ROOT)}: missing body close for shared tracking script")
            continue
        updated = updated[:body_end.start()] + TRACKING + "\n" + updated[body_end.start():]
        updated = re.sub(r"""href=(["'])([^"']+)\1""", lambda m: clean_href(m, path), updated, flags=re.I)
        updated = re.sub(r"mailto:[^'\"\s<>]+", "mailto:info@uscableinternet.com", updated, flags=re.I)
        # State and city provider pages receive an explicit editorial verification marker.
        if path.name.startswith("internet-providers-") or path.parent.name.startswith("internet-providers-"):
            todo = "<!-- TODO: Verify state/local broadband office programs, provider footprints, and rural or disaster-specific notes against official primary sources before adding or updating claims. -->"
            if todo not in updated:
                main_tag = re.search(r"<main\b[^>]*>", updated, flags=re.I)
                if main_tag:
                    updated = updated[:main_tag.end()] + "\n" + todo + updated[main_tag.end():]
        legacy_disclosure_patterns = (
            r"some links.{0,120}affiliate links",
            r"independent authorized dealer or sales partner",
            r"may earn commissions from",
            r"certain phone inquiries.{0,120}sales partner",
        )
        if any(re.search(pattern, updated, re.I) for pattern in legacy_disclosure_patterns):
            errors.append(f"{path.relative_to(ROOT)}: outdated or inconsistent body disclosure remains")
        if updated != original:
            path.write_text(updated, encoding="utf-8")
            changed += 1
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    print(f"Updated {changed} of {len(pages)} HTML files with shared navigation, footer, disclosure, tracking, and clean internal links.")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
