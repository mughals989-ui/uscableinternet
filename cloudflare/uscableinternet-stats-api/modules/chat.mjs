import { pushNotify } from "./push.mjs";
const CHAT_ORIGINS = new Set(["https://uscableinternet.com","https://www.uscableinternet.com"]);
const chatJson = (data, status, origin) => Response.json(data, {
  status: status || 200,
  headers: {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "POST,OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "86400",
    "vary": "Origin",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer"
  }
});
const chatClean = (value, max) => String(value == null ? "" : value).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
async function chatTokenHash(token) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
function chatToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function schedulePush(ctx, env, payload) {
  if (ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(pushNotify(env, payload).catch(() => null));
  }
}
export async function publicChatRoute(request, env, url, ctx) {
  const origin = request.headers.get("Origin") || "";
  if (!CHAT_ORIGINS.has(origin)) return new Response("Forbidden", { status: 403, headers: { "cache-control": "no-store" } });
  if (request.method === "OPTIONS") return new Response(null, { headers: {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "POST,OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "86400",
    "vary": "Origin"
  }});
  if (request.method !== "POST") return chatJson({ error: "Method not allowed." }, 405, origin);
  if (Number(request.headers.get("content-length") || 0) > 7000) return chatJson({ error: "Message is too large." }, 413, origin);
  let body;
  try { body = await request.json(); } catch { return chatJson({ error: "Invalid request." }, 400, origin); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return chatJson({ error: "Invalid request." }, 400, origin);
  const db = env.DB;
  if (url.pathname === "/chat-api/start") {
    if (chatClean(body.website, 200)) return chatJson({ error: "Unable to start this chat." }, 400, origin);
    const name = chatClean(body.name, 80) || null;
    const email = chatClean(body.email, 254).toLowerCase() || null;
    const message = chatClean(body.message, 1500);
    if (!message) return chatJson({ error: "Please enter a message." }, 400, origin);
    if (email && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) return chatJson({ error: "Enter a valid email address or leave it blank." }, 400, origin);
    const busy = await db.prepare("SELECT COUNT(*) AS total FROM chat_conversations WHERE created_at>=datetime('now','-10 minutes')").first();
    if (Number(busy && busy.total || 0) >= 20) return chatJson({ error: "Chat is busy right now. Please call 888-630-3881." }, 429, origin);
    const id = crypto.randomUUID();
    const token = chatToken();
    const tokenHash = await chatTokenHash(token);
    const savedResults = await db.batch([
      db.prepare("INSERT INTO chat_conversations (id,token_hash,visitor_name,visitor_email,status,unread_for_admin,last_message,last_sender,last_message_at,last_visitor_message_at) VALUES (?,?,?,?,'open',1,?,'visitor',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)").bind(id, tokenHash, name, email, message),
      db.prepare("INSERT INTO chat_messages (conversation_id,sender,message) VALUES (?,'visitor',?)").bind(id, message)
    ]);
    const saved = savedResults[1];
    schedulePush(ctx,env,{title:"New website chat",body:(name||"Website visitor")+" sent a message.",url:"/admin/stats/"});
    return chatJson({
      ok: true,
      conversation_id: id,
      token,
      last_message_id: saved.meta && saved.meta.last_row_id || 0,
      message: { id: saved.meta && saved.meta.last_row_id || 0, sender: "visitor", message, created_at: new Date().toISOString() }
    }, 201, origin);
  }
  if (url.pathname === "/chat-api/messages") {
    const id = chatClean(body.conversation_id, 64);
    const token = chatClean(body.token, 100);
    const after = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Number.parseInt(body.after, 10) || 0));
    if (!/^[0-9a-f-]{36}$/i.test(id) || token.length < 40) return chatJson({ error: "Chat session not found." }, 404, origin);
    const tokenHash = await chatTokenHash(token);
    const result = await db.prepare("SELECT c.status,m.id,m.sender,m.message,m.created_at FROM chat_conversations c LEFT JOIN chat_messages m ON m.conversation_id=c.id AND m.id>? WHERE c.id=? AND c.token_hash=? ORDER BY m.id ASC LIMIT 51")
      .bind(after, id, tokenHash).all();
    const rows = result.results || [];
    if (!rows.length) return chatJson({ error: "Chat session not found." }, 404, origin);
    return chatJson({
      status: rows[0].status,
      messages: rows.filter(row => row.id !== null).map(row => ({ id: row.id, sender: row.sender, message: row.message, created_at: row.created_at }))
    }, 200, origin);
  }
  if (url.pathname === "/chat-api/message") {
    const id = chatClean(body.conversation_id, 64);
    const token = chatClean(body.token, 100);
    const message = chatClean(body.message, 1500);
    if (!/^[0-9a-f-]{36}$/i.test(id) || token.length < 40) return chatJson({ error: "Chat session not found." }, 404, origin);
    if (!message) return chatJson({ error: "Please enter a message." }, 400, origin);
    const tokenHash = await chatTokenHash(token);
    const gate = await db.prepare("UPDATE chat_conversations SET unread_for_admin=1,last_message=?,last_sender='visitor',last_message_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,last_visitor_message_at=CURRENT_TIMESTAMP,status='open' WHERE id=? AND token_hash=? AND (last_visitor_message_at IS NULL OR last_visitor_message_at<=datetime('now','-4 seconds'))")
      .bind(message, id, tokenHash).run();
    if (!gate.meta || gate.meta.changes !== 1) return chatJson({ error: "Please wait a few seconds before sending another message." }, 429, origin);
    const saved = await db.prepare("INSERT INTO chat_messages (conversation_id,sender,message) VALUES (?,'visitor',?)").bind(id, message).run();
    schedulePush(ctx,env,{title:"New website chat message",body:message.slice(0,140),url:"/admin/stats/"});
    return chatJson({ ok: true, message: { id: saved.meta && saved.meta.last_row_id || 0, sender: "visitor", message, created_at: new Date().toISOString() } }, 201, origin);
  }
  return chatJson({ error: "Not found." }, 404, origin);
}
