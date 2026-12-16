"""Single source of truth for the shared USCableInternet.com site chrome and disclosure."""
PHONE_DISPLAY = "888-630-3881"
PHONE_TEL = "8886303881"
DISCLOSURE = (
    "We may receive compensation for qualifying new system purchases attributed through our "
    "Frontpoint Consumer Affiliate Program link. Frontpoint states that qualifying customers must "
    "activate the system and complete the 30-day risk-free trial. Promo code 961 is for orders placed "
    "with a Frontpoint sales team member. Other provider links are direct official links unless "
    "identified as affiliate links. Calls to 888-630-3881, including certain DIRECTV inquiries, may "
    "be handled by an authorized DIRECTV dealer, and compensation may be received for qualifying sales."
)

def disclosure_banner():
    return f'<div class="disc">{DISCLOSURE} <a href="/affiliate-disclosure">Affiliate disclosure</a></div>'

def header():
    return f'''<header><a class="skip-link" href="#main-content">Skip to content</a><div class="w bar"><a class="logo" href="/">US Cable Internet</a>
<button class="nav-toggle" type="button" aria-expanded="false" aria-controls="primary-navigation"><span class="nav-toggle-bars" aria-hidden="true"></span><span>Menu</span></button>
<nav id="primary-navigation" aria-label="Main navigation"><a href="/internet">Internet</a><a href="/fiber">Fiber</a><a href="/tv">TV</a><a href="/streaming">Streaming</a><a href="/wireless">5G Wireless</a><a href="/check-address">Check Address</a><a href="/states">By State</a><a href="/guides">Guides</a><a href="/blog">Blog</a><a href="/about">About</a><a href="/contact">Contact</a><a class="nav-call" href="tel:{PHONE_TEL}" aria-label="Call {PHONE_DISPLAY}">Call</a></nav></div></header>'''

def footer():
    return f'''<footer><div class="w"><div class="cols">
<div><h4>Compare</h4><a href="/internet">Internet Plans</a><a href="/fiber">Fiber Internet</a><a href="/tv">TV Packages</a><a href="/streaming">Streaming Services</a><a href="/wireless">5G Home Internet</a></div>
<div><h4>Tools</h4><a href="/check-address">Check Address</a><a href="/states">Internet by State</a><a href="/guides">Guides</a><a href="/blog">Blog</a></div>
<div><h4>Company</h4><a href="/about">About Us</a><a href="/about#methodology">Methodology</a><a href="/contact">Contact Us</a><a href="tel:{PHONE_TEL}">Call {PHONE_DISPLAY}</a></div>
<div><h4>Legal</h4><a href="/privacy">Privacy Policy</a><a href="/terms">Terms of Use</a><a href="/affiliate-disclosure">Affiliate Disclosure</a><a href="/privacy#do-not-sell">Do Not Sell My Info</a></div>
</div><p style="margin-top:24px">© 2026 USCableInternet.com. {DISCLOSURE} <a href="tel:{PHONE_TEL}">{PHONE_DISPLAY}</a></p></div></footer>'''
