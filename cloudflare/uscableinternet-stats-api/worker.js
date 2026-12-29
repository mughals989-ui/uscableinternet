import { authorized, json, cleanText } from "./modules/shared.mjs";
import { publicChatRoute } from "./modules/chat.mjs";
import { parseMailPart, decodeMailHeader, mailHtmlToText } from "./modules/mail.mjs";
import { pushNotify } from "./modules/push.mjs";
import { notifyNewLeads } from "./modules/lead-alerts.mjs";
import { crmRoute } from "./modules/crm-route.mjs";
import { crmV2Route } from "./modules/v2-route.mjs";
import { geminiAssistantRoute } from "./modules/ai-assistant.mjs";

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(notifyNewLeads(env));
  },
  async email(message, env, ctx) {
    try {
      if(String(message.to||"").toLowerCase()!=="info@uscableinternet.com"){message.setReject("This address is not configured for CRM delivery.");return;}
      if(Number(message.rawSize||0)>1500000){message.setReject("This message is too large for the CRM inbox.");return;}
      const raw=await new Response(message.raw).text();if(raw.length>1500000){message.setReject("This message is too large for the CRM inbox.");return;}
      const n=raw.search(/\r?\n\r?\n/),head=n>=0?raw.slice(0,n):"";
      const get=k=>{const m=head.match(new RegExp("(?:^|\\r?\\n)"+k+":\\s*([^\\r\\n]*(?:\\r?\\n[ \\t][^\\r\\n]*)*)","i"));return m?m[1].replace(/\r?\n[ \t]+/g," ").trim():"";};
      const parsed=parseMailPart(raw),subject=decodeMailHeader(get("subject")).slice(0,180)||"(no subject)";
      const sender=String(message.from||"").toLowerCase().slice(0,254),recipient=String(message.to||"").toLowerCase().slice(0,254);
      if(!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(sender)){message.setReject("A valid sender address is required.");return;}
      const body=(parsed.text||mailHtmlToText(parsed.html)||(parsed.attachments?"[Message contains attachments but no readable text body.]":"[No readable message body.]")).slice(0,30000)+(parsed.attachments?"\n\n[Attachments were received but are not stored in this CRM.]":"");
      const messageId=cleanText(get("message-id"),180),inReplyTo=cleanText(get("in-reply-to"),180),refs=cleanText(get("references"),1000),ids=(refs||"").match(/<[^>]+>/g)||[],priorId=inReplyTo||(ids.length?ids[ids.length-1]:null);
      const prior=priorId?await env.DB.prepare("SELECT thread_id,message_id FROM email_messages WHERE message_id=? LIMIT 1").bind(priorId).first():null;
      const threadId=prior?(prior.thread_id||prior.message_id):messageId||crypto.randomUUID();
      await env.DB.prepare("INSERT OR IGNORE INTO email_messages(direction,sender_email,recipient_email,subject,body_text,message_id,in_reply_to,references_header,thread_id,status,is_read,received_at) VALUES('inbound',?,?,?,?,?,?,?,?, 'received',0,CURRENT_TIMESTAMP)").bind(sender,recipient,subject,body,messageId,inReplyTo,refs,threadId).run();
      if(ctx&&typeof ctx.waitUntil==="function")ctx.waitUntil(pushNotify(env,{title:"New email received",body:sender+" · "+subject,url:"/admin/stats/"}).catch(()=>null));

    } catch { try{message.setReject("The CRM could not safely store this message. Please try again later.");}catch{} }
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/chat-api/")) { try { return await publicChatRoute(request, env, url, ctx); } catch (error) { return new Response("Chat is temporarily unavailable.", { status: 503, headers: { "cache-control": "no-store" } }); } }
    if (!url.pathname.startsWith("/admin/stats/api/")) return new Response("Not found", { status: 404 });
    if (!["GET","POST","PATCH","DELETE"].includes(request.method)) return json({ error: "Method not allowed" }, 405);
    if (!await authorized(request)) {
      return new Response("Unauthorized", { status: 401, headers: { "cache-control": "no-store" } });
    }
    if (url.pathname === "/admin/stats/api/ai/assistant") {
      try { return await geminiAssistantRoute(request, env, crmRoute); } catch { return json({ error: "CRM AI request failed." }, 500); }
    }
    if (url.pathname.startsWith("/admin/stats/api/v2/")) {
      try { return await crmV2Route(request, env, url); } catch {
        return json({ ok: false, error: { code: "INTERNAL_ERROR", message: "CRM API v2 request failed." } }, 500);
      }
    }
    if (url.pathname !== "/admin/stats/api/data") {
      try { return await crmRoute(request, env, url); } catch (error) {
        const detail=String(error?.message||error);
        const quota=/7500|free tier daily row read limit/i.test(detail);
        return json({error:quota?"Cloudflare D1's free daily row-read allowance has been reached. It resets at midnight UTC.":detail.slice(0,200)},quota?503:500);
      }
    }
    if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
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
      const detail=String(error?.message||error);
      const quota=/7500|free tier daily row read limit/i.test(detail);
      return json({
        error:quota?"Cloudflare D1's free daily row-read allowance has been reached. Analytics will be available again after midnight UTC.":"Unable to load dashboard data.",
        detail:detail.slice(0,240)
      },quota?503:500);
    }
  }
};