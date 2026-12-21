const VAPID_PUBLIC_KEY = "BNtOfHz1vD-GdsgrxVqd7XxVt1rHgZMe6b2jmveS39XoqixW2zUCwRmXhICnINs2NTia53EVfzAPpLaIjUPMFUU";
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
    await pushNotify(env,{title:"New website chat",body:(name||"Website visitor")+" sent a message.",url:"/admin/stats/"});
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
    await pushNotify(env,{title:"New website chat message",body:message.slice(0,140),url:"/admin/stats/"});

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

function decodeMailPart(body,encoding){
  if(encoding==="base64"){try{const b=atob(body.replace(/\s/g,""));return new TextDecoder().decode(Uint8Array.from(b,c=>c.charCodeAt(0)));}catch{return "";}}
  if(encoding==="quoted-printable"){const bytes=[];for(let i=0;i<body.length;i++){if(body[i]==="="&&body[i+1]==="\r"&&body[i+2]==="\n"){i+=2;continue;}if(body[i]==="="&&/^[0-9a-f]{2}$/i.test(body.slice(i+1,i+3))){bytes.push(parseInt(body.slice(i+1,i+3),16));i+=2;}else bytes.push(body.charCodeAt(i)&255);}return new TextDecoder().decode(new Uint8Array(bytes));}
  return body;
}
function decodeMailHeader(v){return String(v||"").replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi,(_,cs,k,d)=>{try{return k.toLowerCase()==="b"?decodeMailPart(d,"base64"):decodeMailPart(d.replace(/_/g," "),"quoted-printable");}catch{return d;}}).replace(/\r?\n[ \t]+/g," ").trim();}
function parseMailPart(raw,depth=0){
  if(depth>5)return {text:"",html:"",attachments:0};
  const n=raw.search(/\r?\n\r?\n/);if(n<0)return {text:"",html:"",attachments:0};
  const h=raw.slice(0,n),b=raw.slice(n).replace(/^\r?\n\r?\n/,"");
  const get=k=>{const m=h.match(new RegExp("(?:^|\\r?\\n)"+k+":\s*([^\\r\\n]*(?:\\r?\\n[ \\t][^\\r\\n]*)*)","i"));return m?m[1].replace(/\r?\n[ \t]+/g," ").trim():"";};
  const type=get("content-type")||"text/plain",enc=(get("content-transfer-encoding")||"").toLowerCase(),disp=get("content-disposition")||"";
  const boundary=(type.match(/boundary="?([^";]+)"?/i)||[])[1];
  if(/attachment/i.test(disp)||/filename=/i.test(disp))return {text:"",html:"",attachments:1};
  if(/^multipart\//i.test(type)&&boundary){let text="",html="",attachments=0;for(const part of b.split("--"+boundary).filter(x=>x.trim()&&!/^--\s*$/.test(x.trim()))){const p=parseMailPart(part.replace(/^\r?\n/,"").replace(/\r?\n$/,""),depth+1);if(!text&&p.text)text=p.text;if(!html&&p.html)html=p.html;attachments+=p.attachments;}return {text,html,attachments};}
  const decoded=decodeMailPart(b.trimEnd(),enc);
  return /^text\/html/i.test(type)?{text:"",html:decoded,attachments:0}:/^text\/plain/i.test(type)?{text:decoded,html:"",attachments:0}:{text:"",html:"",attachments:0};
}
function mailHtmlToText(v){
  let html=String(v||"").replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi," ");
  html=html.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi,(_,attrs,inner)=>{
    const hrefMatch=attrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const href=hrefMatch?(hrefMatch[1]||hrefMatch[2]||hrefMatch[3]||"").trim():"";
    const label=inner.replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim();
    if(/^https?:\/\//i.test(href))return label&&label!==href?label+" ("+href+")":href;
    return label;
  });
  return html.replace(/<br\s*\/?>/gi,"\n").replace(/<li\b[^>]*>/gi,"• ").replace(/<\/(?:p|div|h[1-6]|li|tr)>/gi,"\n").replace(/<[^>]+>/g," ").replace(/&nbsp;/gi," ").replace(/&amp;/gi,"&").replace(/&lt;/gi,"<").replace(/&gt;/gi,">").replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/[ \t]+\n/g,"\n").replace(/\n{3,}/g,"\n\n").trim();
}
async function sendCrmEmail(env,db,o){
  if(!env.BREVO_API_KEY)return {error:"Email sending is not configured.",status:503};
  const html=o.message.split("\n").map(x=>"<p>"+x.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")+"</p>").join("");
  const headers={};if(o.parent&&o.parent.message_id){headers["In-Reply-To"]=o.parent.message_id;const refs=[o.parent.references_header,o.parent.message_id].filter(Boolean).join(" ").slice(-900);if(refs)headers.References=refs;}
  let response;try{response=await fetch("https://api.brevo.com/v3/smtp/email",{method:"POST",headers:{"api-key":env.BREVO_API_KEY,"accept":"application/json","content-type":"application/json"},body:JSON.stringify({sender:{name:"Cable Internet US",email:"info@uscableinternet.com"},to:[{email:o.recipient,...(o.recipientName?{name:o.recipientName}:{})}],replyTo:{email:"info@uscableinternet.com",name:"Cable Internet US"},...(Object.keys(headers).length?{headers}:{}),subject:o.subject,textContent:o.message,htmlContent:html}),signal:AbortSignal.timeout(15000)});}catch{return {error:"Brevo could not be reached. Check CRM history before retrying.",status:502};}
  if(!response.ok){const detail=await response.text().catch(()=>"");return {error:"Brevo did not accept this email request.",detail:detail.slice(0,300),status:502};}
  const result=await response.json().catch(()=>({})),messageId=cleanText(result.messageId,180),threadId=o.parent?(o.parent.thread_id||o.parent.message_id||String(o.parent.id)):messageId;
  try {
    await db.batch([
      db.prepare("INSERT INTO email_logs(recipient_email,recipient_name,subject,message_id,status) VALUES(?,?,?,?,'accepted')").bind(o.recipient,o.recipientName||null,o.subject,messageId),
      db.prepare("INSERT INTO email_messages(direction,sender_email,recipient_email,subject,body_text,message_id,in_reply_to,references_header,thread_id,status,is_read,sent_at) VALUES('outbound','info@uscableinternet.com',?,?,?,?,?,?,?,'accepted',1,CURRENT_TIMESTAMP)").bind(o.recipient,o.subject,o.message,messageId,o.parent&&o.parent.message_id||null,headers.References||null,threadId)
    ]);
    return {ok:true,message_id:messageId,history_saved:true};
  } catch {
    return {ok:true,message_id:messageId,history_saved:false,warning:"Brevo accepted the email, but CRM history could not be saved. Check delivery before retrying."};
  }
}


function pushB64(bytes){return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/g,"");}
function pushUnb64(value){const s=String(value).replace(/-/g,"+").replace(/_/g,"/");return Uint8Array.from(atob(s+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));}
function pushConcat(...parts){const size=parts.reduce((n,p)=>n+p.length,0),out=new Uint8Array(size);let at=0;for(const p of parts){out.set(p,at);at+=p.length;}return out;}
async function pushHmac(key,data){const k=await crypto.subtle.importKey("raw",key,{name:"HMAC",hash:"SHA-256"},false,["sign"]);return new Uint8Array(await crypto.subtle.sign("HMAC",k,data));}
async function pushExpand(prk,info,length){let out=new Uint8Array(0),prev=new Uint8Array(0),counter=1;while(out.length<length){prev=await pushHmac(prk,pushConcat(prev,info,new Uint8Array([counter++])));out=pushConcat(out,prev);}return out.slice(0,length);}
async function pushEncrypt(subscription,payload){
  const uaPub=pushUnb64(subscription.keys.p256dh),auth=pushUnb64(subscription.keys.auth);
  const uaKey=await crypto.subtle.importKey("raw",uaPub,{name:"ECDH",namedCurve:"P-256"},false,[]);
  const server=await crypto.subtle.generateKey({name:"ECDH",namedCurve:"P-256"},true,["deriveBits"]);
  const serverPub=new Uint8Array(await crypto.subtle.exportKey("raw",server.publicKey));
  const shared=new Uint8Array(await crypto.subtle.deriveBits({name:"ECDH",public:uaKey},server.privateKey,256));
  const prk=await pushHmac(auth,shared);
  const info=pushConcat(new TextEncoder().encode("WebPush: info\0"),uaPub,serverPub);
  const ikm=await pushExpand(prk,info,32),salt=crypto.getRandomValues(new Uint8Array(16));
  const prk2=await pushHmac(salt,ikm);
  const cek=await pushExpand(prk2,new TextEncoder().encode("Content-Encoding: aes128gcm\0"),16);
  const nonce=await pushExpand(prk2,new TextEncoder().encode("Content-Encoding: nonce\0"),12);
  const aes=await crypto.subtle.importKey("raw",cek,{name:"AES-GCM"},false,["encrypt"]);
  const plain=pushConcat(new TextEncoder().encode(JSON.stringify(payload)),new Uint8Array([2]));
  const cipher=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv:nonce},aes,plain));
  const rs=new Uint8Array([0,0,16,0]),header=pushConcat(salt,rs,new Uint8Array([serverPub.length]),serverPub);
  return pushConcat(header,cipher);
}
async function pushSendOne(env,subscription,payload){
  const endpoint=new URL(subscription.endpoint),aud=endpoint.origin,now=Math.floor(Date.now()/1000);
  const enc=new TextEncoder(),head=pushB64(enc.encode(JSON.stringify({typ:"JWT",alg:"ES256"}))),body=pushB64(enc.encode(JSON.stringify({aud,exp:now+43200,sub:"mailto:info@uscableinternet.com"})));
  const signing=enc.encode(head+"."+body),jwk=JSON.parse(env.VAPID_PRIVATE_JWK);
  const privateKey=await crypto.subtle.importKey("jwk",jwk,{name:"ECDSA",namedCurve:"P-256"},false,["sign"]);
  const sig=new Uint8Array(await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},privateKey,signing));
  const token=head+"."+body+"."+pushB64(sig),encrypted=await pushEncrypt(subscription,payload);
  const response=await fetch(subscription.endpoint,{method:"POST",headers:{
    "Authorization":"vapid t="+token+", k="+(env.VAPID_PUBLIC_KEY||VAPID_PUBLIC_KEY),
    "Content-Encoding":"aes128gcm","Content-Type":"application/octet-stream","TTL":"86400","Urgency":"high"
  },body:encrypted,signal:AbortSignal.timeout(10000)});
  const detail=(await response.text().catch(()=>"")).replace(/[\\u0000-\\u001f\\u007f]/g," ").slice(0,180);
  return {status:response.status,detail};
}
async function pushNotify(env,payload){
  if(!env.VAPID_PRIVATE_JWK)return {configured:false,attempted:0,sent:0,failed:0,devices:[]};
  const result=await env.DB.prepare("SELECT endpoint,p256dh,auth,created_at FROM push_subscriptions").all();
  const rows=result.results||[];let sent=0,failed=0,removed=0;
  const devices=[];
  for(const row of rows){
    let host="unknown",status=null,detail="";
    try{
      host=new URL(row.endpoint).hostname;
      const result=await pushSendOne(env,{endpoint:row.endpoint,keys:{p256dh:row.p256dh,auth:row.auth}},payload);
      status=result.status;detail=result.detail;
      if(status>=200&&status<300)sent++;
      else{
        failed++;
        if(status===404||status===410){
          await env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint=?").bind(row.endpoint).run();
          removed++;
        }
      }
    }catch(error){
      failed++;
      detail=String(error&&error.message||error||"Unknown push error").replace(/[\\u0000-\\u001f\\u007f]/g," ").slice(0,180);
    }
    devices.push({host,status,detail:detail||null,expired:status===404||status===410,created_at:row.created_at||null});
  }
  return {configured:true,attempted:rows.length,sent,failed,removed,devices};
}

async function brevoCampaignRequest(env, path) {
  if(!env.BREVO_API_KEY) return {error:"Brevo campaign sync is not configured.",status:503};
  let response;
  try {
    response=await fetch("https://api.brevo.com/v3/"+path,{
      method:"GET",
      headers:{"api-key":env.BREVO_API_KEY,"accept":"application/json"},
      signal:AbortSignal.timeout(15000)
    });
  } catch {
    return {error:"Brevo could not be reached. Try refreshing the campaign list.",status:502};
  }
  const payload=await response.json().catch(()=>({}));
  if(!response.ok) return {error:response.status===401||response.status===403?"Brevo authorization failed. Reconnect the Brevo integration.":"Brevo campaign data is temporarily unavailable.",status:response.status===401||response.status===403?503:502};
  return {payload};
}

async function brevoApiRequest(env, path, method="GET", data=null) {
  if(!env.BREVO_API_KEY)return {error:"Brevo is not configured.",status:503};
  let response;
  try{
    response=await fetch("https://api.brevo.com/v3/"+path,{
      method,
      headers:{"api-key":env.BREVO_API_KEY,"accept":"application/json",...(data?{"content-type":"application/json"}:{})},
      ...(data?{body:JSON.stringify(data)}:{}),
      signal:AbortSignal.timeout(20000)
    });
  }catch{return {error:"Brevo could not be reached. Please try again.",status:502};}
  const payload=await response.json().catch(()=>({}));
  if(!response.ok)return {error:response.status===401||response.status===403?"Brevo authorization failed. Reconnect the Brevo integration.":cleanText(payload.message||payload.code||"Brevo rejected the request.",220),status:response.status};
  return {payload,status:response.status};
}
function campaignEscape(value){
  return String(value||"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
}
function crmCampaignHtml(message,buttonText,buttonUrl){
  const paragraphs=String(message).replace(/\r\n?/g,"\n").split(/\n{2,}/).map(p=>"<p style=\"margin:0 0 16px;line-height:1.65\">"+campaignEscape(p).replace(/\n/g,"<br>")+"</p>").join("");
  const button=buttonUrl?"<p style=\"margin:24px 0\"><a href=\""+campaignEscape(buttonUrl)+"\" style=\"display:inline-block;background:#2458c6;color:#fff;text-decoration:none;padding:13px 22px;border-radius:7px;font-weight:700\">"+campaignEscape(buttonText||"Learn more")+"</a></p>":"";
  return "<!doctype html><html><body style=\"margin:0;padding:28px 16px;background:#f4f7fb;font-family:Arial,sans-serif;color:#24344f\"><div style=\"max-width:620px;margin:auto;background:#fff;padding:30px;border-radius:12px\"><div style=\"font-size:18px;font-weight:700;margin-bottom:24px\">US Cable Internet</div>"+paragraphs+button+"</div></body></html>";
}

async function crmRoute(request, env, url) {
  const db=env.DB,path=url.pathname,method=request.method;
  const idMatch=path.match(/^\/admin\/stats\/api\/leads\/(\d+)(?:\/(activity))?$/);
  const taskMatch=path.match(/^\/admin\/stats\/api\/tasks\/(\d+)$/);
  const body=async()=>{const limit=(path==="/admin/stats/api/leads/import"||path==="/admin/stats/api/email-lists/import")?500000:20000;if(Number(request.headers.get("content-length")||0)>limit)throw new Error("Request too large.");try{return await request.json();}catch{throw new Error("Invalid JSON body.");}};

  if(path==="/admin/stats/api/push/config"&&method==="GET")return json({publicKey:env.VAPID_PUBLIC_KEY||VAPID_PUBLIC_KEY});
  if(path==="/admin/stats/api/push/test"&&method==="POST"){const result=await pushNotify(env,{title:"US Cable CRM test alert",body:"Your phone push notifications are connected.",url:"/admin/stats/"});return json({ok:result.sent>0,...result},result.configured?200:503);}
  if(path==="/admin/stats/api/push/subscriptions"&&method==="POST"){
    const b=await body(),endpoint=String(b.endpoint||""),p256dh=String(b.keys&&b.keys.p256dh||""),auth=String(b.keys&&b.keys.auth||"");
    let parsed;try{parsed=new URL(endpoint);}catch{return json({error:"Invalid push endpoint."},400);}
    if(parsed.protocol!=="https:"||endpoint.length>2048||p256dh.length>200||auth.length>100)return json({error:"Invalid push subscription."},400);
    await db.prepare("INSERT INTO push_subscriptions(endpoint,p256dh,auth,created_at) VALUES(?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(endpoint) DO UPDATE SET p256dh=excluded.p256dh,auth=excluded.auth").bind(endpoint,p256dh,auth).run();
    return json({ok:true});
  }
  if(path==="/admin/stats/api/push/subscriptions"&&method==="DELETE"){
    const b=await body(),endpoint=String(b.endpoint||"");if(!endpoint||endpoint.length>2048)return json({error:"Invalid endpoint."},400);
    await db.prepare("DELETE FROM push_subscriptions WHERE endpoint=?").bind(endpoint).run();return json({ok:true});
  }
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

  if(path==="/admin/stats/api/email-lists"&&method==="GET"){
    const result=await db.prepare("SELECT l.id,l.name,l.created_at,l.brevo_list_id,COUNT(c.id) AS contacts FROM email_lists l LEFT JOIN email_list_contacts c ON c.list_id=l.id GROUP BY l.id ORDER BY l.created_at DESC,l.id DESC").all();
    return json({lists:result.results||[]});
  }
  if(path==="/admin/stats/api/email-lists/import"&&method==="POST"){
    const b=await body(),listName=cleanText(b.name,80),rows=Array.isArray(b.rows)?b.rows:null;
    if(!listName||!/[a-z0-9]/i.test(listName))return json({error:"Enter a valid list name."},400);
    if(!rows||rows.length<1||rows.length>500)return json({error:"Upload between 1 and 500 contacts per CSV file."},400);
    const seen=new Set(),valid=[],counts={duplicates:0,noConsent:0,invalid:0};
    for(const row of rows){
      if(!row||typeof row!=="object"||Array.isArray(row)){counts.invalid++;continue;}
      const email=cleanText(row.email,254)?.toLowerCase(),name=cleanText(row.name,120)||null;
      if(!email||!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)){counts.invalid++;continue;}
      if(!(row.email_consent===true||row.email_consent===1)){counts.noConsent++;continue;}
      if(seen.has(email)){counts.duplicates++;continue;}seen.add(email);
      valid.push({email,name});
    }
    const existingList=await db.prepare("SELECT id FROM email_lists WHERE name=? COLLATE NOCASE").bind(listName).first();
    let duplicates=counts.duplicates;
    if(existingList&&valid.length){
      for(const row of valid){if(await db.prepare("SELECT id FROM email_list_contacts WHERE list_id=? AND email=? COLLATE NOCASE").bind(existingList.id,row.email).first()){duplicates++;row.skip=true;}}
    }
    const accepted=valid.filter(x=>!x.skip);
    if(existingList){const current=await db.prepare("SELECT COUNT(*) AS total FROM email_list_contacts WHERE list_id=?").bind(existingList.id).first();if(Number(current&&current.total||0)+accepted.length>1000)return json({error:"Each CRM email list supports up to 1,000 consented contacts. Create a separate list for additional contacts."},400);}
    else if(accepted.length>1000)return json({error:"Each CRM email list supports up to 1,000 consented contacts. Split the upload into separate lists."},400);
    if(b.preview===true)return json({valid:accepted.length,duplicates,noConsent:counts.noConsent,invalid:counts.invalid,existingList:!!existingList,preview:accepted.slice(0,10)});
    if(b.commit!==true)return json({error:"Confirm the import before saving contacts."},400);
    if(!accepted.length)return json({imported:0,duplicates,noConsent:counts.noConsent,invalid:counts.invalid});
    await db.prepare("INSERT OR IGNORE INTO email_lists(name) VALUES(?)").bind(listName).run();
    const list=await db.prepare("SELECT id FROM email_lists WHERE name=? COLLATE NOCASE").bind(listName).first();
    const statements=accepted.map(row=>db.prepare("INSERT OR IGNORE INTO email_list_contacts(list_id,email,name,consent_source) VALUES(?,?,?,'CSV import with explicit consent')").bind(list.id,row.email,row.name));
    await db.batch(statements);
    return json({ok:true,imported:accepted.length,duplicates,noConsent:counts.noConsent,invalid:counts.invalid,list_id:list.id},201);
  }
  const emailListSendMatch=path.match(/^\/admin\/stats\/api\/email-lists\/(\d+)\/send$/);
  if(emailListSendMatch&&method==="POST"){
    const listId=Number(emailListSendMatch[1]),b=await body();
    if(!Number.isSafeInteger(listId)||listId<1)return json({error:"Invalid email list."},400);
    if(b.confirm_send!==true)return json({error:"Explicit send confirmation is required."},400);
    const subject=cleanText(b.subject,180),message=typeof b.message==="string"?b.message.replace(/\r\n?/g,"\n").trim():"";
    if(!subject||/[\r\n]/.test(subject))return json({error:"Enter a valid subject."},400);
    if(!message||message.length>12000)return json({error:"Email body must contain 1–12,000 characters."},400);
    let buttonUrl=cleanText(b.button_url,1000),buttonText=cleanText(b.button_text,80);
    if(buttonUrl){try{const u=new URL(buttonUrl);if(u.protocol!=="https:")throw new Error();buttonUrl=u.toString();}catch{return json({error:"The button link must be a valid HTTPS URL."},400);}}
    const list=await db.prepare("SELECT id,name,brevo_list_id FROM email_lists WHERE id=?").bind(listId).first();
    if(!list)return json({error:"Email list not found."},404);
    const contactsResult=await db.prepare("SELECT email,name FROM email_list_contacts WHERE list_id=? ORDER BY id LIMIT 1000").bind(listId).all();
    const contacts=contactsResult.results||[];
    if(!contacts.length)return json({error:"This list has no consented contacts to send to."},400);
    let brevoListId=Number(list.brevo_list_id)||0;
    if(!brevoListId){
      const folderResult=await brevoApiRequest(env,"contacts/folders?limit=50&offset=0");
      if(folderResult.error)return json({error:folderResult.error},folderResult.status>=500?folderResult.status:502);
      const folders=folderResult.payload.folders||[];
      if(!folders.length)return json({error:"No Brevo contact folder is available. Create a folder in Brevo, then retry."},503);
      const created=await brevoApiRequest(env,"contacts/lists","POST",{name:"CRM - "+list.name,folderId:Number(folders[0].id)});
      if(created.error)return json({error:created.error},502);
      brevoListId=Number(created.payload.id)||0;
      if(!brevoListId)return json({error:"Brevo did not return a contact-list ID."},502);
      await db.prepare("UPDATE email_lists SET brevo_list_id=? WHERE id=?").bind(brevoListId,listId).run();
    }
    let synced=0,suppressed=0,failed=0;
    for(let i=0;i<contacts.length;i+=4){
      const chunk=contacts.slice(i,i+4);
      const outcomes=await Promise.all(chunk.map(async contact=>{
        const key=encodeURIComponent(contact.email);
        const existing=await brevoApiRequest(env,"contacts/"+key);
        if(existing.error&&existing.status!==404)return {failed:true};
        if(existing.payload&&existing.payload.emailBlacklisted)return {suppressed:true};
        const parts=(contact.name||"").trim().split(/\s+/),attributes={};
        if(parts[0])attributes.FIRSTNAME=parts[0];
        if(parts.length>1)attributes.LASTNAME=parts.slice(1).join(" ");
        const bodyData={attributes,listIds:[brevoListId]};
        const saved=existing.payload
          ?await brevoApiRequest(env,"contacts/"+key,"PUT",bodyData)
          :await brevoApiRequest(env,"contacts","POST",{email:contact.email,...bodyData,updateEnabled:true});
        return saved.error?{failed:true}:{synced:true};
      }));
      for(const outcome of outcomes){if(outcome.synced)synced++;else if(outcome.suppressed)suppressed++;else failed++;}
    }
    if(failed)return json({error:"Brevo contact sync was incomplete. No campaign was sent. "+synced+" synced, "+suppressed+" suppressed, "+failed+" failed. Retry after checking the contacts."},502);
    if(!synced)return json({error:"All contacts were suppressed by Brevo; no campaign was sent."},400);
    const htmlContent=crmCampaignHtml(message,buttonText,buttonUrl);
    const campaignName=("CRM - "+list.name+" - "+subject).slice(0,100);
    const created=await brevoApiRequest(env,"emailCampaigns","POST",{name:campaignName,subject,sender:{name:"US Cable Internet",email:"info@uscableinternet.com"},replyTo:"info@uscableinternet.com",recipients:{listIds:[brevoListId]},htmlContent,tag:"crm-email-center"});
    if(created.error)return json({error:"Contacts synced, but Brevo could not create the campaign: "+created.error},502);
    const campaignId=Number(created.payload.id);
    if(!campaignId)return json({error:"Brevo did not return a campaign ID. No send was attempted."},502);
    const sent=await brevoApiRequest(env,"emailCampaigns/"+campaignId+"/sendNow","POST",{});
    if(sent.error)return json({error:"Campaign "+campaignId+" was created but Brevo did not confirm sending. Check CRM campaign reports before retrying to avoid a duplicate send.",campaign_id:campaignId},502);
    return json({ok:true,campaign_id:campaignId,list_id:listId,recipient_count:synced,suppressed_count:suppressed,status:"sent"},201);
  }

  if(path==="/admin/stats/api/email-campaigns"&&method==="GET"){
    const result=await brevoCampaignRequest(env,"emailCampaigns?type=classic&limit=50&offset=0&sort=desc&statistics=globalStats");
    if(result.error)return json({error:result.error},result.status);
    const campaigns=Array.isArray(result.payload.campaigns)?result.payload.campaigns:[];
    return json({campaigns:campaigns.map(c=>({
      id:c.id,name:c.name,subject:c.subject,status:c.status,createdAt:c.createdAt,
      scheduledAt:c.scheduledAt,modifiedAt:c.modifiedAt,
      statistics:c.statistics?{globalStats:c.statistics.globalStats||{}}:{globalStats:{}}
    })),count:Number(result.payload.count||campaigns.length),syncedAt:new Date().toISOString()});
  }
  const campaignMatch=path.match(/^\/admin\/stats\/api\/email-campaigns\/(\d+)$/);
  if(campaignMatch&&method==="GET"){
    const campaignId=Number(campaignMatch[1]);
    if(!Number.isSafeInteger(campaignId)||campaignId<1)return json({error:"Invalid campaign ID."},400);
    const result=await brevoCampaignRequest(env,"emailCampaigns/"+campaignId+"?statistics=globalStats");
    if(result.error)return json({error:result.error},result.status);
    const c=result.payload||{};
    return json({campaign:{
      id:c.id,name:c.name,subject:c.subject,status:c.status,createdAt:c.createdAt,
      scheduledAt:c.scheduledAt,modifiedAt:c.modifiedAt,sender:c.sender||null,
      replyTo:c.replyTo||null,recipients:c.recipients||{},
      statistics:c.statistics?{globalStats:c.statistics.globalStats||{}}:{globalStats:{}}
    }});
  }
  const emailLogMatch=path.match(/^\/admin\/stats\/api\/email-logs\/(\d+)$/);
  if(emailLogMatch&&method==="DELETE"){
    const logId=Number(emailLogMatch[1]);
    const existing=await db.prepare("SELECT id,message_id FROM email_logs WHERE id=?").bind(logId).first();
    if(!existing)return json({error:"Sent email record not found."},404);
    if(existing.message_id){
      await db.batch([
        db.prepare("DELETE FROM email_messages WHERE message_id=?").bind(existing.message_id),
        db.prepare("DELETE FROM email_logs WHERE id=?").bind(logId)
      ]);
    }else{
      await db.prepare("DELETE FROM email_logs WHERE id=?").bind(logId).run();
    }
    return json({ok:true,deleted:true});
  }
  const emailMatch=path.match(/^\/admin\/stats\/api\/emails\/(\d+)(?:\/(read|reply|delete))?$/);
  if(path==="/admin/stats/api/emails"&&method==="GET"){
    const [sent,messages,unread]=await Promise.all([
      db.prepare("SELECT id,recipient_email,recipient_name,subject,message_id,status,sent_at FROM email_logs ORDER BY id DESC LIMIT 100").all(),
      db.prepare("SELECT id,direction,sender_email,recipient_email,subject,substr(body_text,1,220) AS preview,status,is_read,received_at,sent_at,thread_id FROM email_messages ORDER BY COALESCE(received_at,sent_at) DESC,id DESC LIMIT 100").all(),
      db.prepare("SELECT COUNT(*) AS total FROM email_messages WHERE direction='inbound' AND is_read=0").first()
    ]);
    return json({emails:sent.results||[],messages:messages.results||[],unread:unread&&unread.total||0});
  }
  if(emailMatch){
    const id=Number(emailMatch[1]),action=emailMatch[2]||"";
    if(action==="read"&&method==="POST"){const r=await db.prepare("UPDATE email_messages SET is_read=1 WHERE id=? AND direction='inbound'").bind(id).run();if(!r.meta||r.meta.changes!==1)return json({error:"Incoming email not found."},404);return json({ok:true});}
    if(action==="delete"&&method==="DELETE"){
      const existing=await db.prepare("SELECT id,direction,message_id FROM email_messages WHERE id=?").bind(id).first();
      if(!existing)return json({error:"Email not found."},404);
      if(existing.direction==="outbound"&&existing.message_id){
        await db.batch([
          db.prepare("DELETE FROM email_logs WHERE message_id=?").bind(existing.message_id),
          db.prepare("DELETE FROM email_messages WHERE id=?").bind(id)
        ]);
      }else{
        await db.prepare("DELETE FROM email_messages WHERE id=?").bind(id).run();
      }
      return json({ok:true,deleted:true});
    }
    if(action==="reply"&&method==="POST"){
      const b=await body(),message=String(b.message||"").replace(/\r\n?/g,"\n").trim();
      if(!message||message.length>5000)return json({error:"Reply must contain 1–5,000 characters."},400);
      const parent=await db.prepare("SELECT * FROM email_messages WHERE id=? AND direction='inbound'").bind(id).first();
      if(!parent)return json({error:"Incoming email not found."},404);
      if(!parent.sender_email||!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(parent.sender_email))return json({error:"Sender address is invalid."},400);
      const sent=await sendCrmEmail(env,db,{recipient:parent.sender_email,subject:/^re:/i.test(parent.subject)?"Re: "+parent.subject:"Re: "+parent.subject,message,parent});
      if(sent.error)return json({error:sent.error,detail:sent.detail},sent.status);
      return json({ok:true,message_id:sent.message_id,history_saved:sent.history_saved,warning:sent.warning},201);
    }
    if(!action&&method==="GET"){
      const email=await db.prepare("SELECT * FROM email_messages WHERE id=?").bind(id).first();
      if(!email)return json({error:"Email not found."},404);
      if(email.direction==="inbound")await db.prepare("UPDATE email_messages SET is_read=1 WHERE id=?").bind(id).run();
      return json({email});
    }
  }
  if(path==="/admin/stats/api/emails"&&method==="POST"){
    const b=await body(),recipient=cleanText(b.recipient_email,254)?.toLowerCase(),recipientName=cleanText(b.recipient_name,120),subject=cleanText(b.subject,180),message=b.message==null?"":String(b.message).replace(/\r\n?/g,"\n").trim();
    if(b.confirm_individual!==true)return json({error:"Confirm this is an appropriate individual business email."},400);
    if(!recipient||recipient.length>254||!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(recipient))return json({error:"Enter one valid recipient email address."},400);
    if(!subject||/[\r\n]/.test(subject))return json({error:"A valid email subject is required."},400);
    if(!message||message.length>5000)return json({error:"Message must contain 1–5,000 characters."},400);
    const sent=await sendCrmEmail(env,db,{recipient,recipientName,subject,message,parent:null});
    if(sent.error)return json({error:sent.error,detail:sent.detail},sent.status);
    return json({ok:true,message_id:sent.message_id,history_saved:sent.history_saved,warning:sent.warning},201);
  }
  if(path==="/admin/stats/api/leads/import"&&method==="POST"){
    const b=await body(),rows=Array.isArray(b.rows)?b.rows:null;
    if(!rows||rows.length<1||rows.length>100)return json({error:"Upload between 1 and 100 contact rows at a time."},400);
    const normalized=[],seen=new Set();let invalid=0,duplicates=0;
    for(const row of rows){
      if(!row||typeof row!=="object"||Array.isArray(row)){invalid++;continue;}
      const name=cleanText(row.name,120),email=cleanText(row.email,180)?.toLowerCase()||null;
      if(!name||(email&&!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email))){invalid++;continue;}
      const phone=cleanText(row.phone,50),company=cleanText(row.company,120),source=cleanText(row.source,80)||"Imported CSV";
      const status=CRM_STATUSES.has(row.status)?row.status:"new",priority=CRM_PRIORITIES.has(row.priority)?row.priority:"normal";
      const notes=cleanText(row.notes,4000),consent=row.email_consent===true||row.email_consent===1?1:0;
      if(email){
        if(seen.has(email)){duplicates++;continue;}
        seen.add(email);
        const existing=await db.prepare("SELECT id FROM leads WHERE lower(trim(email))=? LIMIT 1").bind(email).first();
        if(existing){duplicates++;continue;}
      }
      normalized.push({name,email,phone,company,source,status,priority,notes,consent});
    }
    if(b.preview===true)return json({valid:normalized.length,duplicates,invalid,preview:normalized.slice(0,10).map(({name,email,phone,source})=>({name,email,phone,source}))});
    if(b.commit!==true)return json({error:"Confirm the import before saving contacts."},400);
    if(!normalized.length)return json({imported:0,duplicates,invalid});
    const statements=normalized.map(row=>db.prepare("INSERT INTO leads(name,email,phone,source,status,notes,company,priority,follow_up_at,email_consent,updated_at) VALUES(?,?,?,?,?,?,?,?,NULL,?,CURRENT_TIMESTAMP)").bind(row.name,row.email,row.phone,row.source,row.status,row.notes,row.company,row.priority,row.consent));
    await db.batch(statements);
    return json({ok:true,imported:normalized.length,duplicates,invalid},201);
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

import { authorized, json, cleanText } from "./modules/shared.mjs";
import { publicChatRoute } from "./modules/chat.mjs";
import { parseMailPart, decodeMailHeader } from "./modules/mail.mjs";
import { pushNotify } from "./modules/push.mjs";
import { crmRoute } from "./modules/crm-route.mjs";
import { crmV2Route } from "./modules/v2-route.mjs";

export default {
  async email(message, env) {
    try {
      if(String(message.to||"").toLowerCase()!=="info@uscableinternet.com"){message.setReject("This address is not configured for CRM delivery.");return;}
      if(Number(message.rawSize||0)>1500000){message.setReject("This message is too large for the CRM inbox.");return;}
      const raw=await new Response(message.raw).text();if(raw.length>1500000){message.setReject("This message is too large for the CRM inbox.");return;}
      const n=raw.search(/\r?\n\r?\n/),head=n>=0?raw.slice(0,n):"";
      const get=k=>{const m=head.match(new RegExp("(?:^|\\r?\\n)"+k+":\s*([^\\r\\n]*(?:\\r?\\n[ \\t][^\\r\\n]*)*)","i"));return m?m[1].replace(/\r?\n[ \t]+/g," ").trim():"";};
      const parsed=parseMailPart(raw),subject=decodeMailHeader(get("subject")).slice(0,180)||"(no subject)";
      const sender=String(message.from||"").toLowerCase().slice(0,254),recipient=String(message.to||"").toLowerCase().slice(0,254);
      if(!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(sender)){message.setReject("A valid sender address is required.");return;}
      const body=(parsed.text||mailHtmlToText(parsed.html)||(parsed.attachments?"[Message contains attachments but no readable text body.]":"[No readable message body.]")).slice(0,30000)+(parsed.attachments?"\n\n[Attachments were received but are not stored in this CRM.]":"");
      const messageId=cleanText(get("message-id"),180),inReplyTo=cleanText(get("in-reply-to"),180),refs=cleanText(get("references"),1000),ids=(refs||"").match(/<[^>]+>/g)||[],priorId=inReplyTo||(ids.length?ids[ids.length-1]:null);
      const prior=priorId?await env.DB.prepare("SELECT thread_id,message_id FROM email_messages WHERE message_id=? LIMIT 1").bind(priorId).first():null;
      const threadId=prior?(prior.thread_id||prior.message_id):messageId||crypto.randomUUID();
      await env.DB.prepare("INSERT OR IGNORE INTO email_messages(direction,sender_email,recipient_email,subject,body_text,message_id,in_reply_to,references_header,thread_id,status,is_read,received_at) VALUES('inbound',?,?,?,?,?,?,?,?, 'received',0,CURRENT_TIMESTAMP)").bind(sender,recipient,subject,body,messageId,inReplyTo,refs,threadId).run();
      await pushNotify(env,{title:"New email received",body:sender+" · "+subject,url:"/admin/stats/"});

    } catch { try{message.setReject("The CRM could not safely store this message. Please try again later.");}catch{} }
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/chat-api/")) { try { return await publicChatRoute(request, env, url); } catch (error) { return new Response("Chat is temporarily unavailable.", { status: 503, headers: { "cache-control": "no-store" } }); } }
    if (!url.pathname.startsWith("/admin/stats/api/")) return new Response("Not found", { status: 404 });
    if (!["GET","POST","PATCH","DELETE"].includes(request.method)) return json({ error: "Method not allowed" }, 405);
    if (!await authorized(request)) {
      return new Response("Unauthorized", { status: 401, headers: { "cache-control": "no-store" } });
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