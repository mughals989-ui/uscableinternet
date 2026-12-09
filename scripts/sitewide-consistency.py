#!/usr/bin/env python3
"""Apply the approved shared navigation, legal disclosure, and tracking markup to every HTML page."""
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
DISCLOSURE = (
    "We link directly to official provider websites and do not currently participate in "
    "affiliate programs. Some calls, including certain DIRECTV inquiries, may be handled "
    "by an authorized DIRECTV dealer, and compensation may be received for qualifying sales."
)
BANNER = '<div class="disc">' + DISCLOSURE + ' <a href="/affiliate-disclosure">Affiliate disclosure</a></div>'
HEADER = """<header><div class="w bar"><a class="logo" href="/">US Cable Internet</a>
<nav aria-label="Main navigation"><a href="/internet">Internet</a><a href="/fiber">Fiber</a><a href="/tv">TV</a><a href="/wireless">5G Wireless</a><a href="/check-address">Check Address</a><a href="/states">By State</a><a href="/guides">Guides</a><a href="/blog">Blog</a><a href="/about">About</a><a href="/contact">Contact</a></nav>
<a class="nav-call" href="tel:8886303881">Call 888-630-3881</a></div></header>"""
FOOTER = """<footer><div class="w"><div class="cols">
<div><h4>Compare</h4><a href="/internet">Internet Plans</a><a href="/fiber">Fiber Internet</a><a href="/tv">TV Packages</a><a href="/wireless">5G Home Internet</a></div>
<div><h4>Tools</h4><a href="/check-address">Check Address</a><a href="/states">Internet by State</a><a href="/guides">Guides</a><a href="/blog">Blog</a></div>
<div><h4>Company</h4><a href="/about">About Us</a><a href="/about#methodology">Methodology</a><a href="/contact">Contact Us</a><a href="tel:8886303881">Call 888-630-3881</a></div>
<div><h4>Legal</h4><a href="/privacy">Privacy Policy</a><a href="/terms">Terms of Use</a><a href="/affiliate-disclosure">Affiliate Disclosure</a><a href="/privacy#do-not-sell">Do Not Sell My Info</a></div>
</div><p style="margin-top:24px">© 2026 USCableInternet.com. Independent comparison resource. """ + DISCLOSURE + """ <a href="tel:8886303881">888-630-3881</a></p></div></footer>"""
TRACKING = '<script defer src="/tracking.js?v=1"></script>'

def set_single(html, pattern, replacement, insert_after_body=False):
    matches = list(re.finditer(pattern, html, flags=re.I))
    if matches:
        first = matches[0]
        html = html[:first.start()] + replacement + html[first.end():]
        for match in reversed(matches[1:]):
            html = html[:match.start()] + html[match.end():]
        return html
    if insert_after_body:
        body = re.search(r"<body\\b[^>]*>", html, flags=re.I)
        if not body:
            raise ValueError("document has no body element")
        return html[:body.end()] + "\\n" + replacement + html[body.end():]
    return html

def clean_internal_links(html):
    def replace(match):
        href = match.group(1)
        if not href or href.startswith(("#", "//")) or re.match(r"^[a-z][a-z0-9+.-]*:", href, re.I):
            return match.group(0)
        path, sep, tail = href.partition("#")
        path_only, qsep, query = path.partition("?")
        if not path_only.lower().endswith(".html"):
            return match.group(0)
        clean = path_only[:-5]
        if clean in ("att-fiber-plans",):
            clean = "/fiber"
        elif clean in ("xfinity-internet-plans",):
            clean = "/internet"
        elif clean in ("index", "./index"):
            clean = "/"
        elif not clean.startswith("/"):
            clean = "/" + clean.lstrip("./")
        new_href = clean + (qsep + query if qsep else "") + (sep + tail if sep else "")
        return match.group(0).replace(href, new_href, 1)
    return re.sub(r"""\\bhref=(["'])([^"']+)\\1""", lambda m: replace_href(m), html, flags=re.I)

def replace_href(match):
    href = match.group(2)
    if not href or href.startswith(("#", "//")) or re.match(r"^[a-z][a-z0-9+.-]*:", href, re.I):
        return match.group(0)
    path, sep, tail = href.partition("#")
    path_only, qsep, query = path.partition("?")
    if not path_only.lower().endswith(".html"):
        return match.group(0)
    clean = path_only[:-5]
    if clean == "att-fiber-plans":
        clean = "/fiber"
    elif clean == "xfinity-internet-plans":
        clean = "/internet"
    elif clean in ("index", "./index"):
        clean = "/"
    elif not clean.startswith("/"):
        clean = "/" + clean.lstrip("./")
    new_href = clean + (qsep + query if qsep else "") + (sep + tail if sep else "")
    return match.group(1) + new_href + match.group(1)

def main():
    files = sorted(p for p in ROOT.rglob("*.html") if not any(x in {".git", "_site"} for x in p.parts))
    changed = 0
    errors = []
    for path in files:
        original = path.read_text(encoding="utf-8")
        updated = re.sub(
            r'<script\\b(?=[^>]*\\bsrc\\s*=\\s*["\'][^"\']*(?:skimresources\\.com|skimlinks)[^"\']*["\'])[^>]*>\\s*</script\\s*>',
            "", original, flags=re.I
        )
        updated = re.sub(r'<meta\\b[^>]*(?:skimlinks|skimresources)[^>]*>', "", updated, flags=re.I)
        updated = set_single(updated, r'<div\\b(?=[^>]*\\bclass\\s*=\\s*["\'][^"\']*\\bdisc\\b[^"\']*["\'])[^>]*>[\\s\\S]*?</div>', BANNER, True)
        updated = set_single(updated, r'<header\\b[^>]*>[\\s\\S]*?</header>', HEADER, True)
        updated = set_single(updated, r'<footer\\b[^>]*>[\\s\\S]*?</footer>', FOOTER, False)
        if "</footer>" not in updated:
            body_end = re.search(r"</body\\s*>", updated, flags=re.I)
            if not body_end:
                errors.append(f"{path.relative_to(ROOT)}: missing body/footer")
                continue
            updated = updated[:body_end.start()] + FOOTER + "\\n" + updated[body_end.start():]
        updated = re.sub(r'<script\\b[^>]*src=["\']/tracking\\.js(?:\\?[^"\']*)?["\'][^>]*>\\s*</script\\s*>', "", updated, flags=re.I)
        body_end = re.search(r"</body\\s*>", updated, flags=re.I)
        if not body_end:
            errors.append(f"{path.relative_to(ROOT)}: missing body close")
            continue
        updated = updated[:body_end.start()] + TRACKING + "\\n" + updated[body_end.start():]
        updated = re.sub(r"""\\bhref=(["'])([^"']+\\.html(?:[?#][^"']*)?)\\1""", replace_href, updated, flags=re.I)
        # Keep a single, consistent business contact address wherever an email link appears.
        updated = re.sub(r"""mailto:[^"'\\s<>]+""", "mailto:info@uscableinternet.com", updated, flags=re.I)
        if updated != original:
            path.write_text(updated, encoding="utf-8")
            changed += 1
    if errors:
        print("\\n".join(errors), file=sys.stderr)
        return 1
    print(f"Updated {changed} of {len(files)} HTML files with shared navigation, footer, disclosure, tracking, and clean internal links.")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
