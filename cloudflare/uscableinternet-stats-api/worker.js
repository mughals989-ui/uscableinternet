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
async function publicChatRoute(request, env, url) {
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
    const id = crypto.randomUUID();
    const token = chatToken();
    const tokenHash = await chatTokenHash(token);
    const savedResults = await db.batch([
      db.prepare("INSERT INTO chat_conversations (id,token_hash,visitor_name,visitor_email,status,unread_for_admin,last_message,last_sender,last_message_at,last_visitor_message_at) VALUES (?,?,?,?,'open',1,?,'visitor',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)").bind(id, tokenHash, name, email, message),
      db.prepare("INSERT INTO chat_messages (conversation_id,sender,message) VALUES (?,'visitor',?)").bind(id, message)
    ]);
    const saved = savedResults[1];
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
    return chatJson({ ok: true, message: { id: saved.meta && saved.meta.last_row_id || 0, sender: "visitor", message, created_at: new Date().toISOString() } }, 201, origin);
  }
  return chatJson({ error: "Not found." }, 404, origin);
}

const CRM_STATUSES = new Set(["new","contacted","qualified","proposal","won","lost"]);
const CRM_PRIORITIES = new Set(["low","normal","high"]);
const cleanText = (value, max=500) => value == null ? null : String(value).replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,max) || null;
const validDate = value => {
  if (value == null || value === "") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
};
async function crmRoute(request, env, url) {
  const db=env.DB,path=url.pathname,method=request.method;
  const idMatch=path.match(/^\/admin\/stats\/api\/leads\/(\d+)(?:\/(activity))?$/);
  const taskMatch=path.match(/^\/admin\/stats\/api\/tasks\/(\d+)$/);
  const body=async()=>{if(Number(request.headers.get("content-length")||0)>20000)throw new Error("Request too large.");try{return await request.json();}catch{throw new Error("Invalid JSON body.");}};

  const chatConversationMatch=path.match(/^\/admin\/stats\/api\/chat\/conversations\/([0-9a-f-]{36})(?:\/(messages|reply|read|status|delete))?$/i);
  if(path==="/admin/stats/api/chat/conversations"&&method==="GET"){
    const status=cleanText(url.searchParams.get("status"),10)||"open";
    if(!["open","closed","all"].includes(status))return json({error:"Invalid conversation filter."},400);
    const result=await db.prepare("SELECT id,visitor_name,visitor_email,status,unread_for_admin,last_message,last_sender,last_message_at,created_at FROM chat_conversations "+(status==="all"?"":"WHERE status=? ")+"ORDER BY last_message_at DESC LIMIT 20").bind(...(status==="all"?[]:[status])).all();
    return json({conversations:result.results||[]});
  }
  if(chatConversationMatch){
    const conversationId=chatConversationMatch[1],action=chatConversationMatch[2]||"";
    if(action==="messages"&&method==="GET"){
      const after=Math.max(0,Number.parseInt(url.searchParams.get("after")||"0",10)||0);
      const result=await db.prepare("SELECT c.visitor_name,c.visitor_email,c.status,m.id,m.sender,m.message,m.created_at FROM chat_conversations c LEFT JOIN chat_messages m ON m.conversation_id=c.id AND m.id>? WHERE c.id=? ORDER BY m.id ASC LIMIT 100").bind(after,conversationId).all();
      const rows=result.results||[];
      if(!rows.length)return json({error:"Conversation not found."},404);
      return json({conversation:{visitor_name:rows[0].visitor_name,visitor_email:rows[0].visitor_email,status:rows[0].status},messages:rows.filter(row=>row.id!==null).map(row=>({id:row.id,sender:row.sender,message:row.message,created_at:row.created_at}))});
    }
    if(action==="read"&&method==="POST"){
      await db.prepare("UPDATE chat_conversations SET unread_for_admin=0,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(conversationId).run();
      return json({ok:true});
    }
    if(action==="reply"&&method==="POST"){
      const b=await body(),message=cleanText(b.message,2000);
      if(!message)return json({error:"Reply cannot be empty."},400);
      const exists=await db.prepare("SELECT id FROM chat_conversations WHERE id=?").bind(conversationId).first();
      if(!exists)return json({error:"Conversation not found."},404);
      const saved=await db.prepare("INSERT INTO chat_messages (conversation_id,sender,message) VALUES (?,'admin',?)").bind(conversationId,message).run();
      await db.prepare("UPDATE chat_conversations SET last_message=?,last_sender='admin',unread_for_admin=0,last_message_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(message,conversationId).run();
      return json({ok:true,message:{id:saved.meta&&saved.meta.last_row_id||0,sender:"admin",message,created_at:new Date().toISOString()}},201);
    }
    if(action==="delete"&&method==="DELETE"){
      const existing=await db.prepare("SELECT id FROM chat_conversations WHERE id=?").bind(conversationId).first();
      if(!existing)return json({error:"Conversation not found."},404);
      await db.batch([
        db.prepare("DELETE FROM chat_messages WHERE conversation_id=?").bind(conversationId),
        db.prepare("DELETE FROM chat_conversations WHERE id=?").bind(conversationId)
      ]);
      return json({ok:true,deleted:true});
    }
    if(action==="status"&&method==="PATCH"){
      const b=await body();
      if(!["open","closed"].includes(b.status))return json({error:"Invalid conversation status."},400);
      const updated=await db.prepare("UPDATE chat_conversations SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(b.status,conversationId).run();
      if(!updated.meta||updated.meta.changes!==1)return json({error:"Conversation not found."},404);
      return json({ok:true,status:b.status});
    }
  }

  if(path==="/admin/stats/api/emails"&&method==="GET"){
    const result=await db.prepare("SELECT id,recipient_email,recipient_name,subject,message_id,status,sent_at FROM email_logs ORDER BY id DESC LIMIT 100").all();
    return json({emails:result.results||[]});
  }
  if(path==="/admin/stats/api/emails"&&method==="POST"){
    const b=await body();
    const recipient=cleanText(b.recipient_email,254)?.toLowerCase();
    const recipientName=cleanText(b.recipient_name,120);
    const subject=cleanText(b.subject,180);
    const message=b.message==null?"":String(b.message).replace(/\r\n?/g,"\n").trim();
    if(b.confirm_individual!==true)return json({error:"Confirm that this is an appropriate individual business email."},400);
    if(!recipient||recipient.length>254||!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(recipient))return json({error:"Enter one valid recipient email address."},400);
    if(!subject||/[\r\n]/.test(subject))return json({error:"A valid email subject is required."},400);
    if(!message||message.length>5000)return json({error:"Message must contain 1–5,000 characters."},400);
    if(!env.BREVO_API_KEY)return json({error:"Email sending is not configured yet. Add the BREVO_API_KEY secret to this Cloudflare Worker."},503);
    const html=message.split("\n").map(line=>"<p>"+line.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")+"</p>").join("");
    let response;
    try{
      response=await fetch("https://api.brevo.com/v3/smtp/email",{method:"POST",headers:{"api-key":env.BREVO_API_KEY,"accept":"application/json","content-type":"application/json"},body:JSON.stringify({sender:{name:"Cable Internet US",email:"info@uscableinternet.com"},to:[{email:recipient,...(recipientName?{name:recipientName}:{})}],replyTo:{email:"info@uscableinternet.com",name:"Cable Internet US"},subject,textContent:message,htmlContent:html}),signal:AbortSignal.timeout(15000)});
    }catch{return json({error:"Brevo could not be reached. No send confirmation was received; check email history before retrying."},502);}
    if(!response.ok){
      const detail=await response.text().catch(()=>"");
      return json({error:"Brevo did not accept this email request.",detail:detail.slice(0,300)},502);
    }
    const result=await response.json().catch(()=>({}));
    try{
      await db.prepare("INSERT INTO email_logs(recipient_email,recipient_name,subject,message_id,status) VALUES(?,?,?,?,'accepted')").bind(recipient,recipientName,subject,cleanText(result.messageId,180)).run();
      return json({ok:true,message_id:result.messageId||null,history_saved:true},201);
    }catch{
      return json({ok:true,message_id:result.messageId||null,history_saved:false,warning:"Brevo accepted the email, but the CRM history could not be saved."},201);
    }
  }
  if(path==="/admin/stats/api/leads"&&method==="GET"){
    const status=cleanText(url.searchParams.get("status"),30),search=cleanText(url.searchParams.get("q"),100),clauses=[],params=[];
    if(status&&status!=="all"){clauses.push("l.status = ?");params.push(status);}
    if(search){clauses.push("(l.name LIKE ? OR l.email LIKE ? OR l.phone LIKE ? OR l.company LIKE ?)");params.push("%"+search+"%","%"+search+"%","%"+search+"%","%"+search+"%");}
    const where=clauses.length?"WHERE "+clauses.join(" AND "):"";
    const [result,summary]=await Promise.all([
      db.prepare("SELECT l.id,l.name,l.email,l.phone,l.source,l.status,l.notes,l.created_at,l.updated_at,l.company,l.priority,l.follow_up_at,l.email_consent,(SELECT COUNT(*) FROM tasks t WHERE t.lead_id=l.id AND t.status='open') AS open_tasks FROM leads l "+where+" ORDER BY CASE l.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END,COALESCE(l.follow_up_at,'9999-12-31'),l.updated_at DESC LIMIT 200").bind(...params).all(),
      db.prepare("SELECT (SELECT COUNT(*) FROM leads) AS total,(SELECT COUNT(*) FROM leads WHERE follow_up_at IS NOT NULL AND status NOT IN ('won','lost')) AS scheduled_followups,(SELECT COUNT(*) FROM tasks WHERE status='open' AND due_at IS NOT NULL AND datetime(due_at) < CURRENT_TIMESTAMP) AS overdue_tasks,(SELECT COUNT(*) FROM leads WHERE status='won') AS won").first()
    ]);
    return json({leads:result.results||[],summary});
  }
  if(path==="/admin/stats/api/leads"&&method==="POST"){
    const b=await body(),name=cleanText(b.name,120),status=CRM_STATUSES.has(b.status)?b.status:"new",priority=CRM_PRIORITIES.has(b.priority)?b.priority:"normal",follow=validDate(b.follow_up_at);
    if(!name)return json({error:"A lead name is required."},400);
    if(follow===undefined)return json({error:"Follow-up date is invalid."},400);
    const result=await db.prepare("INSERT INTO leads(name,email,phone,source,status,notes,company,priority,follow_up_at,email_consent,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)").bind(name,cleanText(b.email,180),cleanText(b.phone,50),cleanText(b.source,80),status,cleanText(b.notes,4000),cleanText(b.company,120),priority,follow,b.email_consent===true?1:0).run();
    const leadId=result.meta?.last_row_id;
    await db.prepare("INSERT INTO lead_activity(lead_id,activity_type,details) VALUES(?,?,?)").bind(leadId,"created","Lead created").run();
    return json({lead:await db.prepare("SELECT * FROM leads WHERE id=?").bind(leadId).first()},201);
  }
  if(idMatch){
    const leadId=Number(idMatch[1]);
    if(method==="DELETE"&&!idMatch[2]){
      const existing=await db.prepare("SELECT id FROM leads WHERE id=?").bind(leadId).first();
      if(!existing)return json({error:"Lead not found."},404);
      await db.batch([
        db.prepare("DELETE FROM tasks WHERE lead_id=?").bind(leadId),
        db.prepare("DELETE FROM lead_activity WHERE lead_id=?").bind(leadId),
        db.prepare("DELETE FROM leads WHERE id=?").bind(leadId)
      ]);
      return json({ok:true,deleted:true});
    }
    if(idMatch[2]==="activity"&&method==="GET"){
      const [activities,tasks]=await Promise.all([
        db.prepare("SELECT id,activity_type,details,created_at FROM lead_activity WHERE lead_id=? ORDER BY created_at DESC,id DESC LIMIT 100").bind(leadId).all(),
        db.prepare("SELECT id,title,due_at,status,created_at,completed_at FROM tasks WHERE lead_id=? ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END,COALESCE(due_at,'9999-12-31') LIMIT 100").bind(leadId).all()
      ]);
      return json({activities:activities.results||[],tasks:tasks.results||[]});
    }
    if(idMatch[2]==="activity"&&method==="POST"){
      const b=await body(),details=cleanText(b.details,2000);
      if(!details)return json({error:"Activity note cannot be empty."},400);
      if(!await db.prepare("SELECT id FROM leads WHERE id=?").bind(leadId).first())return json({error:"Lead not found."},404);
      await db.prepare("INSERT INTO lead_activity(lead_id,activity_type,details) VALUES(?,?,?)").bind(leadId,"note",details).run();
      return json({ok:true});
    }
    if(method==="PATCH"){
      const b=await body(),fields={name:"name",email:"email",phone:"phone",source:"source",status:"status",notes:"notes",company:"company",priority:"priority",follow_up_at:"follow_up_at",email_consent:"email_consent"},updates=[],values=[];
      for(const [key,column] of Object.entries(fields)){
        if(!(key in b))continue;
        let value=b[key];
        if(key==="name"){value=cleanText(value,120);if(!value)return json({error:"Lead name cannot be empty."},400);}
        else if(key==="status"){if(!CRM_STATUSES.has(value))return json({error:"Invalid lead status."},400);}
        else if(key==="priority"){if(!CRM_PRIORITIES.has(value))return json({error:"Invalid priority."},400);}
        else if(key==="follow_up_at"){value=validDate(value);if(value===undefined)return json({error:"Follow-up date is invalid."},400);}
        else if(key==="email_consent")value=value===true||value===1?1:0;
        else value=cleanText(value,key==="notes"?4000:key==="email"?180:key==="phone"?50:120);
        updates.push(column+"=?");values.push(value);
      }
      if(!updates.length)return json({error:"No supported fields supplied."},400);
      const previous=await db.prepare("SELECT id,status FROM leads WHERE id=?").bind(leadId).first();
      if(!previous)return json({error:"Lead not found."},404);
      updates.push("updated_at=CURRENT_TIMESTAMP");
      await db.prepare("UPDATE leads SET "+updates.join(",")+" WHERE id=?").bind(...values,leadId).run();
      if(b.status&&b.status!==previous.status)await db.prepare("INSERT INTO lead_activity(lead_id,activity_type,details) VALUES(?,?,?)").bind(leadId,"status_change","Status changed from "+previous.status+" to "+b.status).run();
      return json({lead:await db.prepare("SELECT * FROM leads WHERE id=?").bind(leadId).first()});
    }
    if(method==="GET"){const lead=await db.prepare("SELECT * FROM leads WHERE id=?").bind(leadId).first();return lead?json({lead}):json({error:"Lead not found."},404);}
  }
  if(path==="/admin/stats/api/tasks"&&method==="POST"){
    const b=await body(),title=cleanText(b.title,160),due=validDate(b.due_at);
    if(!title)return json({error:"Task title is required."},400);
    if(due===undefined)return json({error:"Task due date is invalid."},400);
    const leadId=b.lead_id==null||b.lead_id===""?null:Number(b.lead_id);
    if(leadId!==null&&(!Number.isInteger(leadId)||leadId<1))return json({error:"Invalid lead reference."},400);
    if(leadId!==null&&!await db.prepare("SELECT id FROM leads WHERE id=?").bind(leadId).first())return json({error:"Lead not found."},404);
    const result=await db.prepare("INSERT INTO tasks(lead_id,title,due_at,status) VALUES(?,?,?,'open')").bind(leadId,title,due).run();
    if(leadId!==null)await db.prepare("INSERT INTO lead_activity(lead_id,activity_type,details) VALUES(?,?,?)").bind(leadId,"task_created",title).run();
    return json({task:await db.prepare("SELECT * FROM tasks WHERE id=?").bind(result.meta?.last_row_id).first()},201);
  }
  if(taskMatch&&method==="PATCH"){
    const taskId=Number(taskMatch[1]),b=await body();
    if(!["open","completed","cancelled"].includes(b.status))return json({error:"Invalid task status."},400);
    const task=await db.prepare("SELECT id,lead_id FROM tasks WHERE id=?").bind(taskId).first();
    if(!task)return json({error:"Task not found."},404);
    await db.prepare("UPDATE tasks SET status=?,completed_at=CASE WHEN ?='completed' THEN CURRENT_TIMESTAMP ELSE NULL END WHERE id=?").bind(b.status,b.status,taskId).run();
    if(task.lead_id!==null)await db.prepare("INSERT INTO lead_activity(lead_id,activity_type,details) VALUES(?,?,?)").bind(task.lead_id,"task_"+b.status,"Task "+b.status).run();
    return json({ok:true});
  }
  return json({error:"Not found."},404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/chat-api/")) { try { return await publicChatRoute(request, env, url); } catch (error) { return new Response("Chat is temporarily unavailable.", { status: 503, headers: { "cache-control": "no-store" } }); } }
    if (!url.pathname.startsWith("/admin/stats/api/")) return new Response("Not found", { status: 404 });
    if (!["GET","POST","PATCH","DELETE"].includes(request.method)) return json({ error: "Method not allowed" }, 405);
    if (!await authorized(request)) {
      return new Response("Unauthorized", { status: 401, headers: { "cache-control": "no-store" } });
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