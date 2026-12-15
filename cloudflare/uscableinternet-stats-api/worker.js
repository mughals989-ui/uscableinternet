const ISSUER = "https://twilight-bread-9f85.cloudflareaccess.com";
const AUDIENCE = "17e757229e056098262923e380cca0a0112b0a81c98df14840ba74c7c0917b02";
let jwksCache = null, jwksFetchedAt = 0;
function decode64url(value) {
  const raw = atob(value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "="));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
async function authorized(request) {
  try {
    const token = request.headers.get("Cf-Access-Jwt-Assertion");
    if (!token) return false;
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const header = JSON.parse(new TextDecoder().decode(decode64url(parts[0])));
    const claims = JSON.parse(new TextDecoder().decode(decode64url(parts[1])));
    const now = Date.now() / 1000;
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (header.alg !== "RS256" || claims.iss !== ISSUER || claims.exp < now ||
        (claims.nbf && claims.nbf > now) || claims.email !== "info@uscableinternet.com" ||
        !audiences.includes(AUDIENCE)) return false;
    if (!jwksCache || Date.now() - jwksFetchedAt > 3600000) {
      const response = await fetch(ISSUER + "/cdn-cgi/access/certs");
      if (!response.ok) return false;
      jwksCache = await response.json();
      jwksFetchedAt = Date.now();
    }
    const jwk = jwksCache.keys.find(key => key.kid === header.kid);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey("jwk", jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, decode64url(parts[2]),
      new TextEncoder().encode(parts[0] + "." + parts[1]));
  } catch {
    return false;
  }
}
const json = (data, status = 200) => Response.json(data, {
  status,
  headers: {
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'"
  }
});
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/admin/stats/api/")) return new Response("Not found", { status: 404 });
    if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
    if (!await authorized(request)) {
      return new Response("Unauthorized", { status: 401, headers: { "cache-control": "no-store" } });
    }
    if (url.pathname !== "/admin/stats/api/data") {\n      try { return await crmRoute(request, env, url); } catch (error) { return json({ error: String(error?.message || error).slice(0,200) }, 400); }\n    }\n    if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
    const days = Math.max(1, Math.min(90, Number.parseInt(url.searchParams.get("days") || "7", 10) || 7));
    const interval = "-" + days + " days";
    try {
      const db = env.DB;
      const [summary, daily, pages, referrers, trafficSources, eventCounts, visitors, activity, leads, cities, states, postalCodes, addressFunnel, providerClicks, phoneClicks, landingPages, exitPages] = await Promise.all([
        db.prepare("SELECT (SELECT COUNT(*) FROM visitor_events WHERE event_type='page_view' AND created_at >= datetime('now', ?)) AS pageViews, (SELECT COUNT(DISTINCT session_id) FROM visitor_events WHERE created_at >= datetime('now', ?)) AS uniqueVisitors, (SELECT COUNT(*) FROM visitor_sessions WHERE last_seen >= datetime('now','-5 minutes')) AS liveVisitors, (SELECT COUNT(*) FROM visitor_sessions WHERE first_seen >= datetime('now', ?)) AS sessions, (SELECT COUNT(*) FROM visitor_events WHERE event_type='page_view' AND created_at >= datetime('now','-1 day') ) AS pageViews24h, (SELECT COUNT(*) FROM leads) AS totalLeads, (SELECT COUNT(*) FROM leads WHERE date(created_at) >= date('now','-30 days')) AS leads30d").bind(interval, interval, interval).first(),
        db.prepare("SELECT date(created_at) AS day, COUNT(*) AS views, COUNT(DISTINCT session_id) AS visitors FROM visitor_events WHERE event_type='page_view' AND created_at >= datetime('now', ?) GROUP BY date(created_at) ORDER BY day").bind(interval).all(),
        db.prepare("SELECT page_path, COUNT(*) AS views, COUNT(DISTINCT session_id) AS visitors FROM visitor_events WHERE event_type='page_view' AND created_at >= datetime('now', ?) GROUP BY page_path ORDER BY views DESC LIMIT 12").bind(interval).all(),
        db.prepare("SELECT CASE WHEN referrer_host IS NULL OR trim(referrer_host)='' THEN 'Direct' WHEN referrer_host IN ('uscableinternet.com','www.uscableinternet.com') THEN 'Legacy / unknown' ELSE referrer_host END AS referrer, COUNT(*) AS visits, COUNT(DISTINCT session_id) AS visitors FROM visitor_events WHERE event_type='page_view' AND created_at >= datetime('now', ?) GROUP BY CASE WHEN referrer_host IS NULL OR trim(referrer_host)='' THEN 'Direct' WHEN referrer_host IN ('uscableinternet.com','www.uscableinternet.com') THEN 'Legacy / unknown' ELSE referrer_host END ORDER BY visits DESC LIMIT 12").bind(interval).all(),
        db.prepare("WITH ranked AS (SELECT session_id, referrer_host, ROW_NUMBER() OVER (PARTITION BY session_id ORDER BY created_at ASC, id ASC) AS rn FROM visitor_events WHERE event_type='page_view' AND created_at >= datetime('now', ?)), classified AS (SELECT session_id, CASE WHEN referrer_host IS NULL OR trim(referrer_host)='' THEN 'Direct' WHEN referrer_host IN ('uscableinternet.com','www.uscableinternet.com') THEN 'Legacy / unknown' WHEN lower(referrer_host) LIKE '%google.%' OR lower(referrer_host) LIKE '%bing.com' OR lower(referrer_host) LIKE '%yahoo.%' OR lower(referrer_host) LIKE '%duckduckgo.%' OR lower(referrer_host) LIKE '%ecosia.org' OR lower(referrer_host) LIKE '%search.brave.com' OR lower(referrer_host) LIKE '%yandex.%' OR lower(referrer_host) LIKE '%baidu.com' OR lower(referrer_host) LIKE '%startpage.com' OR lower(referrer_host) LIKE '%search.aol.com' THEN 'Organic search' ELSE 'Referral' END AS source FROM ranked WHERE rn=1) SELECT source, COUNT(*) AS sessions FROM classified GROUP BY source ORDER BY CASE source WHEN 'Organic search' THEN 1 WHEN 'Direct' THEN 2 WHEN 'Referral' THEN 3 ELSE 4 END").bind(interval).all(),
        db.prepare("SELECT event_type, COUNT(*) AS total FROM visitor_events WHERE created_at >= datetime('now', ?) GROUP BY event_type ORDER BY total DESC").bind(interval).all(),
        db.prepare("SELECT current_path, page_views, first_seen, last_seen, city, region AS state, postal_code AS zip FROM visitor_sessions WHERE last_seen >= datetime('now','-5 minutes') ORDER BY last_seen DESC LIMIT 20").all(),
        db.prepare("SELECT event_type, page_path, created_at FROM visitor_events WHERE created_at >= datetime('now','-15 minutes') ORDER BY created_at DESC LIMIT 30").all(),
        db.prepare("SELECT status, COUNT(*) AS total FROM leads GROUP BY status ORDER BY total DESC").all(),
        db.prepare("SELECT s.city, s.region AS state, COUNT(*) AS visitors FROM visitor_sessions s WHERE s.city IS NOT NULL AND EXISTS (SELECT 1 FROM visitor_events e WHERE e.session_id=s.session_id AND e.event_type='page_view' AND e.created_at >= datetime('now', ?)) GROUP BY s.city, s.region ORDER BY visitors DESC, city LIMIT 20").bind(interval).all(),
        db.prepare("SELECT s.region AS state, COUNT(*) AS visitors FROM visitor_sessions s WHERE s.region IS NOT NULL AND EXISTS (SELECT 1 FROM visitor_events e WHERE e.session_id=s.session_id AND e.event_type='page_view' AND e.created_at >= datetime('now', ?)) GROUP BY s.region ORDER BY visitors DESC, state LIMIT 20").bind(interval).all(),
        db.prepare("SELECT s.postal_code AS zip, s.city, s.region AS state, COUNT(*) AS visitors FROM visitor_sessions s WHERE s.postal_code IS NOT NULL AND EXISTS (SELECT 1 FROM visitor_events e WHERE e.session_id=s.session_id AND e.event_type='page_view' AND e.created_at >= datetime('now', ?)) GROUP BY s.postal_code, s.city, s.region ORDER BY visitors DESC, zip LIMIT 30").bind(interval).all(),
        db.prepare("SELECT event_type, COUNT(*) AS total FROM visitor_events WHERE event_type IN ('address_check_start','address_check_submit','address_check_results') AND created_at >= datetime('now', ?) GROUP BY event_type ORDER BY CASE event_type WHEN 'address_check_start' THEN 1 WHEN 'address_check_submit' THEN 2 ELSE 3 END").bind(interval).all(),
        db.prepare("SELECT page_path, COUNT(*) AS clicks, COUNT(DISTINCT session_id) AS visitors FROM visitor_events WHERE event_type='provider_click' AND created_at >= datetime('now', ?) GROUP BY page_path ORDER BY clicks DESC LIMIT 15").bind(interval).all(),
        db.prepare("SELECT page_path, COUNT(*) AS clicks, COUNT(DISTINCT session_id) AS visitors FROM visitor_events WHERE event_type='phone_click' AND created_at >= datetime('now', ?) GROUP BY page_path ORDER BY clicks DESC LIMIT 15").bind(interval).all(),
        db.prepare("WITH ranked AS (SELECT session_id, page_path, ROW_NUMBER() OVER (PARTITION BY session_id ORDER BY created_at ASC, id ASC) AS rn FROM visitor_events WHERE event_type='page_view' AND created_at >= datetime('now', ?)) SELECT page_path, COUNT(*) AS sessions FROM ranked WHERE rn=1 GROUP BY page_path ORDER BY sessions DESC LIMIT 15").bind(interval).all(),
        db.prepare("WITH ranked AS (SELECT session_id, page_path, ROW_NUMBER() OVER (PARTITION BY session_id ORDER BY created_at DESC, id DESC) AS rn FROM visitor_events WHERE event_type='page_view' AND created_at >= datetime('now', ?)) SELECT page_path, COUNT(*) AS sessions FROM ranked WHERE rn=1 GROUP BY page_path ORDER BY sessions DESC LIMIT 15").bind(interval).all()
      ]);
      return json({
        rangeDays: days,
        generatedAt: new Date().toISOString(),
        summary,
        daily: daily.results || [],
        topPages: pages.results || [],
        referrers: referrers.results || [],
        trafficSources: trafficSources.results || [],
        events: eventCounts.results || [],
        liveVisitors: visitors.results || [],
        recentActivity: activity.results || [],
        leadStatuses: leads.results || [],
        visitorCities: cities.results || [],
        visitorStates: states.results || [],
        visitorPostalCodes: postalCodes.results || [],
        addressFunnel: addressFunnel.results || [],
        providerClicks: providerClicks.results || [],
        phoneClicks: phoneClicks.results || [],
        landingPages: landingPages.results || [],
        exitPages: exitPages.results || []
      });
    } catch (error) {
      return json({ error: "Unable to load dashboard data", detail: String(error?.message || error).slice(0, 240) }, 500);
    }
  }
};