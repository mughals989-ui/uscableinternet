"""Single source of truth for the shared USCableInternet.com site chrome and disclosure."""
PHONE_DISPLAY = "888-630-3881"
PHONE_TEL = "8886303881"
DISCLOSURE = (
    "USCableInternet.com participates in the Frontpoint Consumer Affiliate Program. We may receive "
    "compensation for qualifying new system purchases attributed through our Frontpoint affiliate "
    "link. Frontpoint states that qualifying customers must activate the system and complete the "
    "30-day risk-free trial; payout is subject to program rules and agreement terms. Promo code 961 "
    "is for orders placed with a Frontpoint sales team member. Other provider links are direct links "
    "to official provider websites unless specifically identified as affiliate links. Calls to our "
    "listed phone number, including certain DIRECTV inquiries, may be handled by an authorized DIRECTV "
    "dealer, and compensation may be received for qualifying sales."
)

def disclosure_banner():
    return f'<div class="disc">{DISCLOSURE} <a href="/affiliate-disclosure">Affiliate disclosure</a></div>'

def header():
    return f'''<header><a class="skip-link" href="#main-content">Skip to content</a><div class="w bar"><a class="logo" href="/">US Cable Internet</a>
<button class="nav-toggle" type="button" aria-expanded="false" aria-controls="primary-navigation"><span class="nav-toggle-bars" aria-hidden="true"></span><span>Menu</span></button>
<nav id="primary-navigation" aria-label="Main navigation">
<details class="nav-menu" name="primary-navigation"><summary>Internet</summary><div class="nav-menu-panel"><a href="/internet/">Home Internet</a><a href="/fiber/">Fiber</a><a href="/wireless/">5G Wireless</a><a href="/rural-internet/">Rural Internet</a><a href="/check-address">Check Address</a><a href="/states">By State</a></div></details>
<details class="nav-menu" name="primary-navigation"><summary>TV &amp; Streaming</summary><div class="nav-menu-panel"><a href="/tv/">TV</a><a href="/streaming/">Streaming</a><a href="/deals/">Special Offers</a></div></details>
<details class="nav-menu" name="primary-navigation"><summary>Home Services</summary><div class="nav-menu-panel"><a href="/moving/">Moving</a><a href="/home-security/">Home Security</a><a href="/utilities/">Utilities</a></div></details>
<details class="nav-menu" name="primary-navigation"><summary>Resources</summary><div class="nav-menu-panel"><a href="/guides">Guides</a><a href="/blog/">Blog</a><a href="/about">About</a><a href="/contact">Contact</a></div></details>
<a class="nav-call" href="tel:{PHONE_TEL}">Call</a></nav></div></header>'''
def footer():
    return f'''<footer><div class="w"><div class="cols">
<div><h2 class="footer-heading">Compare</h2><a href="/internet">Internet</a><a href="/fiber">Fiber</a><a href="/tv">TV</a><a href="/streaming">Streaming</a><a href="/wireless">5G Wireless</a></div>
<div><h2 class="footer-heading">Home Services</h2><a href="/rural-internet/">Rural Internet</a><a href="/moving/">Moving</a><a href="/home-security/">Home Security</a><a href="/utilities/">Utilities</a></div>
<div><h2 class="footer-heading">Tools &amp; Guides</h2><a href="/check-address">Check Address</a><a href="/states">By State</a><a href="/guides">Guides</a><a href="/blog">Blog</a></div>
<div><h2 class="footer-heading">Company &amp; Legal</h2><a href="/about">About</a><a href="/contact">Contact</a><a href="tel:{PHONE_TEL}">Call {PHONE_DISPLAY}</a><a href="/privacy">Privacy Policy</a><a href="/terms">Terms of Use</a><a href="/affiliate-disclosure">Affiliate Disclosure</a><a href="/privacy#do-not-sell">Do Not Sell My Info</a></div>
</div><p style="margin-top:24px">© 2026 USCableInternet.com. {DISCLOSURE}</p></div></footer>'''
