#!/usr/bin/env python3
"""Apply one accessible site-wide header and footer to every HTML page."""
from pathlib import Path
import argparse
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from site_templates import DISCLOSURE, disclosure_banner
BANNER = disclosure_banner()
NAVIGATION_SCRIPT_VERSION = "5"
# The class is set in the HTML so phones never paint the open menu and then collapse it.
HEADER = """<div class="earnings-strip"><details class="earnings-disclosure"><summary>We may earn money when you click on our links</summary><section class="earnings-panel"><h2>How USCableInternet.com Works</h2><h3>Our Process</h3><p>We help consumers explore internet, TV, and home-service options and make informed decisions. Our website is free to use.</p><h3>How We Compare Providers</h3><p>We consider availability, pricing, technology, features, customer support, and other relevant factors. Confirm current service details directly with the provider.</p><h3>How We Do Our Research</h3><p>We review publicly available provider information, official websites, service details, and other relevant sources to keep our information useful and accurate.</p><h3>How We Make Money</h3><p>USCableInternet.com may receive compensation through qualifying purchases made using our Frontpoint affiliate link. Other provider links generally lead directly to official provider websites unless clearly identified as affiliate links.</p><p>USCableInternet is an independent comparison and referral website, not a provider, authorized dealer or provider representative. Another company may answer some calls, and we may be compensated for qualifying calls or referrals.</p></section></details></div><header class="mobile-nav-ready"><a class="skip-link" href="#main-content">Skip to content</a><div class="w bar"><a class="logo" href="/">US Cable Internet</a>
<button class="nav-toggle" type="button" aria-expanded="false" aria-controls="primary-navigation"><span class="nav-toggle-bars" aria-hidden="true"></span><span>Menu</span></button>
<nav id="primary-navigation" aria-label="Main navigation">
<details class="nav-menu" name="primary-navigation"><summary>Internet</summary><div class="nav-menu-panel"><a href="/internet/">Home Internet</a><a href="/fiber/">Fiber</a><a href="/wireless/">5G Wireless</a><a href="/rural-internet/">Rural Internet</a><a href="/check-address">Check Address</a><a href="/states">By State</a></div></details>
<details class="nav-menu" name="primary-navigation"><summary>TV &amp; Streaming</summary><div class="nav-menu-panel"><a href="/tv/">TV</a><a href="/streaming/">Streaming</a><a href="/deals/">Special Offers</a></div></details>
<details class="nav-menu" name="primary-navigation"><summary>Home Services</summary><div class="nav-menu-panel"><a href="/moving/">Moving</a><a href="/home-security/">Home Security</a><a href="/utilities/">Utilities</a></div></details>
<details class="nav-menu" name="primary-navigation"><summary>Resources</summary><div class="nav-menu-panel"><a href="/guides">Guides</a><a href="/blog/">Blog</a><a href="/about">About</a><a href="/contact">Contact</a></div></details>
<a class="nav-call" href="tel:8886303881">Call</a></nav></div><noscript><style>@media(max-width:900px){header.mobile-nav-ready nav#primary-navigation{display:flex!important}header.mobile-nav-ready .nav-toggle{display:none!important}}</style></noscript></header>"""
FOOTER = f"""<footer><div class="w"><div class="cols">
<div><h2 class="footer-heading">Internet</h2><a href="/internet/">Home Internet</a><a href="/fiber/">Fiber</a><a href="/wireless/">5G Wireless</a><a href="/rural-internet/">Rural Internet</a><a href="/check-address">Check Address</a><a href="/states">By State</a></div>
<div><h2 class="footer-heading">TV &amp; Streaming</h2><a href="/tv/">TV</a><a href="/streaming/">Streaming</a><a href="/deals/">Special Offers</a></div>
<div><h2 class="footer-heading">Home Services</h2><a href="/moving/">Moving</a><a href="/home-security/">Home Security</a><a href="/utilities/">Utilities</a></div>
<div><h2 class="footer-heading">Resources</h2><a href="/guides">Guides</a><a href="/blog/">Blog</a></div>
<div><h2 class="footer-heading">Company &amp; Legal</h2><a href="/about">About</a><a href="/contact">Contact</a><a href="tel:8886303881">Call 888-630-3881</a><small class="phone-disclosure" style="display:block;margin-top:4px;font-size:.78rem;line-height:1.35">USCableInternet is an independent comparison and referral website, not a provider, authorized dealer or provider representative. Another company may answer some calls, and we may be compensated for qualifying calls or referrals.</small><a href="/privacy">Privacy Policy</a><a href="/terms">Terms of Use</a><a href="/affiliate-disclosure">Affiliate Disclosure</a><a href="/privacy#do-not-sell">Do Not Sell My Info</a></div>
</div><p style="margin-top:24px">© 2026 USCableInternet.com.</p></div></footer>"""

def replace_one(pattern: str, replacement: str, html: str, label: str, path: Path, check: bool) -> tuple[str, bool]:
    updated, count = re.subn(pattern, lambda _: replacement, html, count=1, flags=re.I | re.S)
    if count != 1:
        raise ValueError(f"{path.relative_to(ROOT)}: expected exactly one {label}, found {count}")
    changed = updated != html
    if check and changed:
        raise ValueError(f"{path.relative_to(ROOT)}: site-wide {label} is out of sync")
    return updated, changed

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Fail if any HTML page has different site-wide navigation or footer")
    args = parser.parse_args()
    pages = sorted(p for p in ROOT.rglob("*.html") if ".git" not in p.parts and "_site" not in p.parts)
    changed = 0
    for page in pages:
        # Private admin tools own their own shell; never replace it with public site chrome.
        if "admin" in page.relative_to(ROOT).parts:
            continue
        html = page.read_text(encoding="utf-8")
        original_html = html
        # Bump the shared navigation script on every page that loads it.
        navigation_script_pattern = r'''(<script\b[^>]*\bsrc\s*=\s*)(["'])/navigation\.js(?:\?v=(?!5)\d+)?\2'''
        html, navigation_script_updates = re.subn(
            navigation_script_pattern,
            lambda match: f'{match.group(1)}{match.group(2)}/navigation.js?v={NAVIGATION_SCRIPT_VERSION}{match.group(2)}',
            html,
            flags=re.I,
        )
        if args.check and navigation_script_updates:
            raise ValueError(f"{page.relative_to(ROOT)}: navigation.js cache version is outdated; expected v{NAVIGATION_SCRIPT_VERSION}")
        # Keep legacy page variants and generated pages pointed at the dedicated deals page.
        legacy_deals_link = r"""href=(["'])/#provider-deals\1"""
        html, legacy_deals_count = re.subn(legacy_deals_link, lambda match: f'href={match.group(1)}/deals/{match.group(1)}', html)
        if args.check and legacy_deals_count:
            raise ValueError(f"{page.relative_to(ROOT)}: outdated /#provider-deals link; use /deals/")
        # Replace outdated affiliate denials across all legacy page variants.
        # Replace outdated affiliate denials across all legacy page variants.
        legacy_affiliate_sentence = r"(?:We link(?: directly)? to official (?:provider|service) websites and )?do not currently participate in affiliate programs\."
        accurate_affiliate_sentence = DISCLOSURE
        notice_pattern = r"""<p\b(?=[^>]*\bclass\s*=\s*["'][^"']*\bnotice\b[^"']*["'])[^>]*>[\s\S]*?</p>"""
        banner_pattern = r"""<div\b(?=[^>]*\bclass\s*=\s*["'][^"']*\bdisc\b[^"']*["'])[^>]*>[\s\S]*?</div>"""
        html = re.sub(legacy_affiliate_sentence, accurate_affiliate_sentence, html, flags=re.I)
        html = re.sub(r"We do not currently participate in affiliate programs\.", accurate_affiliate_sentence, html, flags=re.I)
        # Replace all legacy DIRECTV-call and authorized-dealer wording.
        approved_phone_disclosure = "USCableInternet is an independent comparison and referral website, not a provider, authorized dealer or provider representative. Another company may answer some calls, and we may be compensated for qualifying calls or referrals."
        legacy_directv_disclosures = (
            r"USCableInternet is an independent comparison site\. Some calls may be handled by an authorized DIRECTV dealer, and we may be compensated for qualifying calls\.",
            r"Calls to our listed phone number, including certain DIRECTV inquiries, may be handled by an authorized DIRECTV dealer, and compensation may be received for qualifying sales\.",
            r"Calls to 888-630-3881, including certain DIRECTV inquiries, may be handled by an authorized DIRECTV dealer, and compensation may be received for qualifying sales\.",
            r"Certain calls to 888-630-3881, including DIRECTV inquiries, may be handled by an authorized DIRECTV dealer; compensation may be received for qualifying sales\.",
            r"Certain calls to 888-630-3881, including DIRECTV inquiries, may be handled by an authorized DIRECTV dealer, and compensation may be received for qualifying sales\.",
            r"Certain DIRECTV calls may (?:also )?be handled by an authorized dealer, with compensation for qualifying sales\.",
            r"Certain DIRECTV calls may be handled by an authorized dealer that may receive compensation for qualifying sales\.",
            r"qualifying DIRECTV phone referrals",
            r"USCableInternet\.com is an independent comparison website(?: and)?(?:, not| is not) an authorized dealer, agent, or representative of any service provider\.",
            r"USCableInternet\.com is not an authorized dealer, agent, or representative of any service provider\.",
            r"We are an independent comparison website and are not an authorized dealer, agent, or representative of any service provider\.",
            r"USCableInternet\.com is not an authorized dealer, agent, or representative of DIRECTV and does not claim compensation from DIRECTV calls or phone sales\.",
            r"USCableInternet\.com is not an authorized dealer, agent, or representative of DIRECTV or any other internet, television, wireless, or home-service provider\.",
            r"USCableInternet\.com is not an authorized dealer, agent, or representative of DIRECTV or any other service provider\.",
            r"(?:Certain |Certain qualifying )?DIRECTV (?:calls|inquiries) may be handled by an authorized (?:DIRECTV )?dealer\.\s*(?:The site|USCableInternet(?:\.com)?) may receive compensation for qualifying sales from those (?:calls|inquiries)\.",
            r"We do not claim compensation from DIRECTV inquiries or phone sales\.",
            r"(?:Certain |Certain qualifying )?DIRECTV (?:calls|inquiries) may be handled by an authorized (?:DIRECTV )?dealer(?: that may receive compensation for qualifying sales| and may result in compensation|, with compensation for qualifying sales|; compensation may be received for qualifying sales)?\.",
            r"USCableInternet\.com does not claim authorized dealer, agent, or representative status with any provider\.",
        )
        for legacy_pattern in legacy_directv_disclosures:
            html = re.sub(legacy_pattern, approved_phone_disclosure, html, flags=re.I)
        # Collapse repeated copies within a single paragraph while preserving its other text and links.
        def dedupe_approved_in_paragraph(match):
            inner = match.group(2)
            first = inner.find(approved_phone_disclosure)
            if first >= 0:
                end = first + len(approved_phone_disclosure)
                inner = inner[:end] + inner[end:].replace(approved_phone_disclosure, "")
            return match.group(1) + inner + match.group(3)
        html = re.sub(r"(<p\b[^>]*>)([\s\S]*?)(</p>)", dedupe_approved_in_paragraph, html, flags=re.I)
        if args.check and any(re.search(pattern, html, flags=re.I) for pattern in legacy_directv_disclosures):
            raise ValueError(f"{page.relative_to(ROOT)}: outdated DIRECTV call/dealer disclosure wording")
        if re.search(banner_pattern, html, flags=re.I):
            html = re.sub(banner_pattern, lambda _: BANNER, html, count=1, flags=re.I)
        # Remove redundant affiliate notices whenever the shared disclosure banner is present.
        if re.search(banner_pattern, html, flags=re.I):
            html = re.sub(notice_pattern, lambda match: "" if re.search(r"(?:Frontpoint Consumer Affiliate Program|affiliate disclosure|Calls to 888-630-3881|Certain DIRECTV calls)", match.group(), flags=re.I) else match.group(), html, flags=re.I)

        has_header = bool(re.search(r"<header\b", html, flags=re.I))
        has_footer = bool(re.search(r"<footer\b", html, flags=re.I))
        if not has_header and not has_footer:
            continue  # Lightweight redirect/alias documents do not render site chrome.
        if has_header != has_footer:
            raise ValueError(f"{page.relative_to(ROOT)}: page has only one of header/footer")
        updated, _ = replace_one(r"(?:<div class=\"earnings-strip\">.*?</section></details></div>\s*)?<header\b[^>]*>.*?</header\s*>", HEADER, html, "header", page, args.check)
        updated, _ = replace_one(r"<footer\b[^>]*>.*?</footer\s*>", FOOTER, updated, "footer", page, args.check)
        footer_match = re.search(r"<footer\b[^>]*>(.*?)</footer\s*>", updated, flags=re.I | re.S)
        footer_html = footer_match.group(1) if footer_match else ""
        footer_phone_links = re.findall(r"<a\b[^>]*href=[\'\"]tel:8886303881[\'\"][^>]*>.*?</a>", footer_html, flags=re.I | re.S)
        footer_without_links = re.sub(r"<a\b[^>]*>.*?</a>", "", footer_html, flags=re.I | re.S)
        footer_phone_text = re.findall(r"888-630-3881", footer_without_links, flags=re.I)
        if len(footer_phone_links) != 1 or footer_phone_text:
            raise ValueError(f"{page.relative_to(ROOT)}: footer must contain exactly one clickable phone link and no standalone phone-number copy")
            raise ValueError(f"{page.relative_to(ROOT)}: footer must contain exactly one clickable phone link and no standalone phone-number copy")
        # Add the disclosure immediately after every visible call-number link.
        phone_note = '<small class="phone-disclosure" style="display:block;margin-top:4px;font-size:.78rem;line-height:1.35">USCableInternet is an independent comparison and referral website, not a provider, authorized dealer or provider representative. Another company may answer some calls, and we may be compensated for qualifying calls or referrals.</small>'
        phone_link_pattern = r'(<a\b(?![^>]*\bnav-call\b)(?=[^>]*\bhref\s*=\s*["\']tel:8886303881["\'])[^>]*>[\s\S]*?</a>)(?!\s*<small class="phone-disclosure")'
        footer_start = re.search(r"<footer\b", updated, flags=re.I)
        body_before_footer = updated[:footer_start.start()] if footer_start else updated
        footer_after = updated[footer_start.start():] if footer_start else ""
        body_before_footer = re.sub(phone_link_pattern, lambda match: match.group(1) + phone_note, body_before_footer, flags=re.I)
        updated = body_before_footer + footer_after
        if updated != original_html:
            if not args.check:
                page.write_text(updated, encoding="utf-8")
                changed += 1
    if args.check:
        print(f"Verified identical site-wide header and footer on {len(pages)} HTML pages.")
    else:
        print(f"Applied the shared header and footer to {changed} of {len(pages)} HTML pages.")
    return 0

if __name__ == "__main__":
    try:
        sys.exit(main())
    except ValueError as exc:
        print(exc, file=sys.stderr)
        sys.exit(1)
