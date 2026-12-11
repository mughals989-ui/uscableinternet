#!/usr/bin/env python3
"""Apply the approved shared navigation, footer, disclosure, and clean URLs to every HTML page."""
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit
import posixpath
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
import sys
sys.path.insert(0, str(ROOT))
from site_templates import DISCLOSURE, disclosure_banner, header as shared_header, footer as shared_footer
BANNER = disclosure_banner()
HEADER = shared_header()
FOOTER = shared_footer()
TRACKING = '<script defer src="/tracking.js?v=1"></script>'
NAVIGATION = '<script defer src="/navigation.js?v=1"></script>'
ACCESSIBILITY_STYLESHEET = '<link rel="stylesheet" href="/accessibility.css?v=1">'
STREAMING_PAGE_NAMES = {
    "apple-tv.html", "best-streaming-services-for-sports.html",
    "best-streaming-services.html", "cheapest-streaming-services.html",
    "disney-plus.html", "hbo-max-vs-paramount-plus.html", "hbo-max.html",
    "how-much-does-streaming-cost.html", "hulu-vs-peacock.html", "hulu.html",
    "netflix-vs-hbo-max.html", "netflix-vs-prime-video.html", "netflix.html",
    "paramount-plus.html", "peacock.html", "prime-video.html",
    "streaming-services-with-live-tv.html", "streaming-tv-vs-cable-tv.html",
    "streaming.html",
}

def is_streaming_page(page):
    return page.name in STREAMING_PAGE_NAMES


def personalize_state_boilerplate(html, page):
    """Localize repeated state-guide advice without adding unverified coverage claims."""
    if page.parent != Path(".") or not page.name.startswith("internet-providers-"):
        return html
    state = page.stem.removeprefix("internet-providers-").replace("-", " ").title()

    # Keep the official FCC link while making the caveat specific to this state.
    html = re.sub(
        r"(The\\s+(?:<a\\b[^>]*>FCC National Broadband Map</a>|FCC National Broadband Map))"
        r"\\s+is useful for researching reported coverage, but it is not an order confirmation\\.",
        lambda match: match.group(1) + f" is a research reference for {state}, not an order confirmation; verify exact-address service directly with each provider.",
        html,
        flags=re.I,
    )
    html = html.replace(
        "Compare internet options in neighboring states to see how provider choices and connection types differ by location.",
        f"Compare nearby state guides to see how internet options differ around {state}.",
    )
    html = html.replace(
        "The best option depends on the networks reaching the property. Compare any available wired service first, then check fixed wireless and satellite where cable or fiber is unavailable.",
        f"For rural homes in {state}, compare any wired service that reaches the property first, then check fixed wireless and satellite options.",
    )
    html = html.replace(
        "Compare the promotional price with the regular rate after the offer ends. Include equipment, installation, taxes, fees, required bundles or AutoPay, data limits and contract terms. Confirm the final quote directly with the provider because offers can change by address and order date.",
        f"When comparing internet plans in {state}, check the regular rate after any promotion, plus equipment, installation, taxes, fees, required bundles or AutoPay, data limits and contract terms. Confirm the final quote directly with the provider because offers can change by address and order date.",
    )
    html = html.replace(
        "Provider offers, speeds and eligibility vary by address. Confirm current terms directly with each provider.",
        f"In {state}, provider offers, speeds and eligibility can vary by address. Confirm current terms directly with each provider.",
    )
    return html

def set_one(html, pattern, replacement):
    matches = list(re.finditer(pattern, html, flags=re.I))
    if not matches:
        return html, False
    first = matches[0]
    updated = html[:first.start()] + replacement + html[first.end():]
    for match in reversed(matches[1:]):
        updated = updated[:match.start()] + updated[match.end():]
    return updated, True

def set_tag_attribute(tag, name, value):
    pattern = re.compile(r'(\b' + re.escape(name) + r'\s*=\s*)(?:"[^"]*"|\'[^\']*\'|[^\s>]+)', re.I)
    if pattern.search(tag):
        return pattern.sub(lambda m: m.group(1) + '"' + value + '"', tag, count=1)
    return tag[:-1] + f' {name}="{value}">'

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

def ensure_social_metadata(html, page):
    """Fill missing social preview fields from the page's own metadata and canonical URL."""
    head_end = re.search(r"</head\s*>", html, re.I)
    if not head_end:
        return html
    head = html[:head_end.start()]
    title_match = re.search(r"<title\b[^>]*>([\s\S]*?)</title>", head, re.I)
    title = re.sub(r"<[^>]+>", "", title_match.group(1)).strip() if title_match else "US Cable Internet"
    description_match = re.search(
        r"""<meta\b(?=[^>]*\bname\s*=\s*["']description["'])[^>]*\bcontent\s*=\s*(["'])(.*?)\1""",
        head, re.I
    )
    description = description_match.group(2).strip() if description_match else ""
    canonical_match = re.search(
        r"""<link\b(?=[^>]*\brel\s*=\s*["']canonical["'])[^>]*\bhref\s*=\s*(["'])(.*?)\1""",
        head, re.I
    )
    canonical = canonical_match.group(2).strip() if canonical_match else ""
    def meta_value(attr, key):
        pattern = r"""<meta\b(?=[^>]*\b""" + attr + r"""\s*=\s*["']""" + re.escape(key) + r"""["'])[^>]*\bcontent\s*=\s*(["'])(.*?)\1"""
        match = re.search(pattern, head, re.I)
        return match.group(2).strip() if match else ""
    og_title = meta_value("property", "og:title") or title
    og_description = meta_value("property", "og:description") or description
    og_image = meta_value("property", "og:image") or "https://uscableinternet.com/assets/og-us-cable-internet.png"
    fields = [
        ("property", "og:title", og_title),
        ("property", "og:description", og_description),
        ("property", "og:type", "article" if page.parts and page.parts[0] == "blog" else "website"),
        ("property", "og:image", og_image),
        ("property", "og:site_name", "US Cable Internet"),
        ("name", "twitter:card", "summary_large_image"),
        ("name", "twitter:title", meta_value("name", "twitter:title") or og_title),
        ("name", "twitter:description", meta_value("name", "twitter:description") or og_description),
        ("name", "twitter:image", meta_value("name", "twitter:image") or og_image),
    ]
    if canonical:
        fields.append(("property", "og:url", canonical))
    additions = []
    for attr, key, value in fields:
        if not meta_value(attr, key) and value:
            escaped = value.replace("&", "&amp;").replace('"', "&quot;")
            additions.append(f'<meta {attr}="{key}" content="{escaped}">')
    if not additions:
        return html
    return html[:head_end.start()] + "\n" + "\n".join(additions) + "\n" + html[head_end.start():]


def normalize_body_disclosures(html, page):
    """Standardize secondary disclosure copy and keep only one body paragraph per page."""
    if page.name == "affiliate-disclosure.html":
        return html

    disclosure_seen = False

    def replace_disclosure(match):
        nonlocal disclosure_seen
        opening, inner = match.group(1), match.group(2)
        visible = re.sub(r"<[^>]+>", " ", inner)
        if not re.search(r"affiliate|commission|compensation|authorized dealer|sales partner", visible, re.I):
            return match.group(0)
        # The sitewide banner already carries the full disclosure. Keep at most
        # one contextual body disclosure; repeated copies add clutter without
        # adding information and can appear several times on state guides.
        if disclosure_seen:
            return ""
        disclosure_seen = True
        link = re.search(
            r'<a\b(?=[^>]*href=["\']/affiliate-disclosure(?:[?#][^"\']*)?["\'])[^>]*>[\s\S]*?</a>',
            inner, flags=re.I
        )
        suffix = inner[link.start():] if link else '<a href="/affiliate-disclosure">Affiliate disclosure</a>'
        return opening + DISCLOSURE + " " + suffix + "</p>"

    return re.sub(
        r"(<p\b[^>]*>)([\s\S]*?)</p>",
        replace_disclosure, html, flags=re.I
    )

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
        streaming_page = is_streaming_page(path)
        # Streaming guides use their own accurate editorial disclaimer and
        # service-specific footer links; preserve those instead of applying
        # the cable/DIRECTV disclosure template to unrelated content.
        if not streaming_page:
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
        # Complete missing social preview tags using this page's title, description, and canonical.
        updated = ensure_social_metadata(updated, path)
        if not streaming_page:
            updated = normalize_body_disclosures(updated, path)
        updated = personalize_state_boilerplate(updated, path)
        if not re.search(r'<link\b[^>]*href=["\']/accessibility\.css(?:\?[^"\']*)?["\']', updated, re.I):
            head_end = re.search(r"</head\s*>", updated, flags=re.I)
            if not head_end:
                errors.append(f"{path.relative_to(ROOT)}: missing head for shared accessibility stylesheet")
                continue
            updated = updated[:head_end.start()] + ACCESSIBILITY_STYLESHEET + "\n" + updated[head_end.start():]
        updated, has_header = set_one(updated, r"<header\b[^>]*>[\s\S]*?</header>", HEADER)
        if not has_header:
            body = re.search(r"<body\b[^>]*>", updated, flags=re.I)
            if not body:
                errors.append(f"{path.relative_to(ROOT)}: missing body for shared header")
                continue
            banner_end = updated.find("</div>", body.end())
            insertion = banner_end + 6 if banner_end >= 0 else body.end()
            updated = updated[:insertion] + "\n" + HEADER + updated[insertion:]
        if not streaming_page:
            updated, has_footer = set_one(updated, r"<footer\b[^>]*>[\s\S]*?</footer>", FOOTER)
            if not has_footer:
                body_end = re.search(r"</body\s*>", updated, flags=re.I)
                if not body_end:
                    errors.append(f"{path.relative_to(ROOT)}: missing body close for shared footer")
                    continue
                updated = updated[:body_end.start()] + FOOTER + "\n" + updated[body_end.start():]
        updated = re.sub(r'<script\b[^>]*src=["\']/tracking\.js(?:\?[^"\']*)?["\'][^>]*>\s*</script\s*>', "", updated, flags=re.I)
        updated = re.sub(r'<script\b[^>]*src=["\']/navigation\.js(?:\?[^"\']*)?["\'][^>]*>\s*</script\s*>', "", updated, flags=re.I)
        body_end = re.search(r"</body\s*>", updated, flags=re.I)
        if not body_end:
            errors.append(f"{path.relative_to(ROOT)}: missing body close for shared tracking script")
            continue
        updated = updated[:body_end.start()] + NAVIGATION + "\n" + TRACKING + "\n" + updated[body_end.start():]
        # Give the shared skip link a stable target on every page.
        if 'href="#main-content"' in updated and not re.search(r'\bid=["\']main-content["\']', updated, re.I):
            main_tag = re.search(r"<main\b[^>]*>", updated, flags=re.I)
            if main_tag:
                tag = main_tag.group(0)
                if re.search(r"\bid\s*=", tag, re.I):
                    updated = updated[:main_tag.start()] + '<span id="main-content" tabindex="-1"></span>\n' + updated[main_tag.start():]
                else:
                    updated = updated[:main_tag.start()] + re.sub(r"<main\b", '<main id="main-content"', tag, count=1, flags=re.I) + updated[main_tag.end():]
            else:
                first_section = re.search(r"<section\b[^>]*>", updated, flags=re.I)
                if first_section:
                    updated = updated[:first_section.start()] + '<span id="main-content" tabindex="-1"></span>\n' + updated[first_section.start():]
                else:
                    errors.append(f"{path.relative_to(ROOT)}: skip link has no main-content target")
        # Prioritize the first content image and defer all subsequent images.
        image_count = [0]
        def optimize_image(match):
            tag = match.group(0)
            is_first = image_count[0] == 0
            image_count[0] += 1
            tag = set_tag_attribute(tag, "loading", "eager" if is_first else "lazy")
            tag = set_tag_attribute(tag, "decoding", "async")
            if is_first:
                tag = set_tag_attribute(tag, "fetchpriority", "high")
            elif re.search(r'\bfetchpriority\s*=', tag, re.I):
                tag = re.sub(r'\s+fetchpriority\s*=\s*(?:"[^"]*"|\'[^\']*\'|[^\s>]+)', "", tag, flags=re.I)
            return tag
        updated = re.sub(r'<img\b[^>]*>', optimize_image, updated, flags=re.I)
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
            r"independent comparison resource",
            r"independent internet\\s*&\\s*tv comparison",
        )
        if any(re.search(pattern, updated, re.I) for pattern in legacy_disclosure_patterns):
            errors.append(f"{path.relative_to(ROOT)}: outdated or inconsistent body disclosure remains")
        affiliate_hosts = r"(?:commissionjunction\.com|cj\.com|impact\.com|awin1\.com|shareasale\.com|rakutenadvertising\.com|skimlinks\.com|skimresources\.com|partnerize\.com|linksynergy\.com|clickbank\.net|flexoffers\.com|pepperjam\.com)"
        if re.search(affiliate_hosts, updated, re.I) or re.search(r'<a\b(?=[^>]*\brel\s*=\s*["\'][^"\']*\bsponsored\b)', updated, re.I):
            errors.append(f"{path.relative_to(ROOT)}: affiliate or sponsored tracking link remains")
        if re.search(r"mailto:(?!info@uscableinternet\.com)", updated, re.I):
            errors.append(f"{path.relative_to(ROOT)}: mailto link does not use the sitewide contact address")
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
