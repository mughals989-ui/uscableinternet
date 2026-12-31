"""Single source of truth for the shared USCableInternet.com site chrome and disclosure."""
PHONE_DISPLAY = "888-630-3881"
PHONE_TEL = "8886303881"
DISCLOSURE = (
    "USCableInternet is an independent comparison and referral website, not a provider, authorized dealer or provider representative. Another company may answer some calls, and we may be compensated for qualifying calls or referrals. "
    "USCableInternet.com may receive compensation from qualifying purchases made through its Frontpoint Consumer Affiliate Program link. "
    "Other provider links lead directly to official provider websites unless specifically identified as affiliate links."
)

def disclosure_banner():
    # The disclosure now lives in the compact top-of-site expandable strip.
    return ""

def header():
    return f'''<div class="earnings-strip"><details class="earnings-disclosure"><summary>We may earn money when you click on our links</summary><section class="earnings-panel"><h2>How USCableInternet.com Works</h2><h3>Our Process</h3><p>We help consumers explore internet, TV, and home-service options and make informed decisions. Our website is free to use.</p><h3>How We Compare Providers</h3><p>We consider availability, pricing, technology, features, customer support, and other relevant factors. Confirm current service details directly with the provider.</p><h3>How We Do Our Research</h3><p>We review publicly available provider information, official websites, service details, and other relevant sources to keep our information useful and accurate.</p><h3>How We Make Money</h3><p>USCableInternet.com may receive compensation through qualifying purchases made using our Frontpoint affiliate link. Other provider links generally lead directly to official provider websites unless clearly identified as affiliate links.</p><p>USCableInternet is an independent comparison and referral website, not a provider, authorized dealer or provider representative. Another company may answer some calls, and we may be compensated for qualifying calls or referrals.</p></section></details></div><header><a class="skip-link" href="#main-content">Skip to content</a><div class="w bar"><a class="logo" href="/">US Cable Internet</a>
<button class="nav-toggle" type="button" aria-expanded="false" aria-controls="primary-navigation"><span class="nav-toggle-bars" aria-hidden="true"></span><span>Menu</span></button>
<nav id="primary-navigation" aria-label="Main navigation">
<details class="nav-menu" name="primary-navigation"><summary>Internet</summary><div class="nav-menu-panel"><a href="/internet/">Home Internet</a><a href="/fiber/">Fiber</a><a href="/wireless/">5G Wireless</a><a href="/rural-internet/">Rural Internet</a><a href="/check-address">Check Address</a><a href="/states">By State</a></div></details>
<details class="nav-menu" name="primary-navigation"><summary>TV &amp; Streaming</summary><div class="nav-menu-panel"><a href="/tv/">TV</a><a href="/streaming/">Streaming</a><a href="/deals/">Special Offers</a></div></details>
<details class="nav-menu" name="primary-navigation"><summary>Home Services</summary><div class="nav-menu-panel"><a href="/moving/">Moving</a><a href="/home-security/">Home Security</a><a href="/utilities/">Utilities</a></div></details>
<details class="nav-menu" name="primary-navigation"><summary>Resources</summary><div class="nav-menu-panel"><a href="/guides">Guides</a><a href="/blog/">Blog</a><a href="/about">About</a><a href="/contact">Contact</a></div></details>
<a class="nav-call" href="tel:8886303881">Call</a></nav></div></header>'''
def footer():
    return f'''<footer><div class="w"><div class="cols">
<div><h2 class="footer-heading">Compare</h2><a href="/internet">Internet</a><a href="/fiber">Fiber</a><a href="/tv">TV</a><a href="/streaming">Streaming</a><a href="/wireless">5G Wireless</a></div>
<div><h2 class="footer-heading">Home Services</h2><a href="/rural-internet/">Rural Internet</a><a href="/moving/">Moving</a><a href="/home-security/">Home Security</a><a href="/utilities/">Utilities</a></div>
<div><h2 class="footer-heading">Tools &amp; Guides</h2><a href="/check-address">Check Address</a><a href="/states">By State</a><a href="/guides">Guides</a><a href="/blog">Blog</a></div>
<div><h2 class="footer-heading">Company &amp; Legal</h2><a href="/about">About</a><a href="/contact">Contact</a><a href="tel:{PHONE_TEL}">Call {PHONE_DISPLAY}</a><small class="phone-disclosure" style="display:block;margin-top:4px;font-size:.78rem;line-height:1.35">USCableInternet is an independent comparison and referral website, not a provider, authorized dealer or provider representative. Another company may answer some calls, and we may be compensated for qualifying calls or referrals.</small><a href="/privacy">Privacy Policy</a><a href="/terms">Terms of Use</a><a href="/affiliate-disclosure">Affiliate Disclosure</a><a href="/privacy#do-not-sell">Do Not Sell My Info</a></div>
</div><p style="margin-top:24px">© 2026 USCableInternet.com.</p></div></footer>'''
