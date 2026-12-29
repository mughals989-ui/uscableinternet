const ALLOWED=new Set(["https://uscableinternet.com","https://www.uscableinternet.com"]);
const RESTRICTED=new Set(["AT","BE","BG","HR","CY","CZ","DK","EE","FI","FR","DE","GR","HU","IS","IE","IT","LV","LI","LT","LU","MT","NL","NO","PL","PT","RO","SK","SI","ES","SE","GB","CH"]);
function countryAllowed(request){const country=String(request.cf&&request.cf.country||"").toUpperCase();return /^[A-Z]{2}$/.test(country)&&country!=="XX"&&!RESTRICTED.has(country)}
function locationFor(request){
  const cf=request.cf||{};
  if(String(cf.country||"").toUpperCase()!=="US")return {city:null,region:null,postalCode:null};
  const clean=value=>{const text=String(value||"").replace(/[\u0000-\u001f\u007f]/g,"").trim();return text?text.slice(0,80):null};
  const postal=String(cf.postalCode||"").trim();
  return {city:clean(cf.city),region:clean(cf.region),postalCode:/^\d{5}(?:-\d{4})?$/.test(postal)?postal:null};
}
const ENQUIRY_TYPES="'rural_internet_lead','moving_lead','home_security_lead','recommendation_lead','repeat_enquiry'";
/* Enforced only once TURNSTILE_SECRET is set, so deploying this file first cannot break the form. */
async function humanVerified(env,request,token){
  if(!env.TURNSTILE_SECRET)return true;
  if(!token||String(token).length>2048)return false;
  try{
    const response=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:String(token),remoteip:request.headers.get("CF-Connecting-IP")||""}),signal:AbortSignal.timeout(10000)});
    const result=await response.json();
    return result.success===true&&result.action==="lead"&&["uscableinternet.com","www.uscableinternet.com"].includes(result.hostname);
  }catch{return false}
}
/* Matches an active lead by email or last 10 phone digits, so repeat enquiries stay on one record. */
async function saveEnquiry(db,lead){
  const {name,email,phone,source,details,marketing,callback}=lead;
  const digits=phone.replace(/\D/g,"").slice(-10);
  const existing=await db.prepare("SELECT id,status FROM leads WHERE archived_at IS NULL AND (lower(trim(email))=? OR (length(?)=10 AND substr(replace(replace(replace(replace(replace(replace(phone,' ',''),'-',''),'(',''),')',''),'.',''),'+',''),-10)=?)) ORDER BY id DESC LIMIT 1").bind(email,digits,digits).first();
  const recent=await db.prepare("SELECT COUNT(*) AS total FROM lead_activity WHERE activity_type IN ("+ENQUIRY_TYPES+") AND created_at>=datetime('now','-1 hour')").first();
  let leadId=existing&&existing.id,repeatToday=false;
  const optIn=marketing&&!await db.prepare("SELECT email FROM email_unsubscribes WHERE email=? COLLATE NOCASE").bind(email).first()?1:0;
  if(existing){
    repeatToday=!!await db.prepare("SELECT id FROM lead_activity WHERE lead_id=? AND activity_type IN ("+ENQUIRY_TYPES+") AND created_at>=datetime('now','-1 day') LIMIT 1").bind(leadId).first();
    /* Consent is only ever added for the matching email address, never removed here. */
    await db.prepare("UPDATE leads SET status=CASE WHEN status='lost' THEN 'new' ELSE status END,email_consent=CASE WHEN ?=1 AND lower(trim(email))=? THEN 1 ELSE email_consent END,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(optIn,email,leadId).run();
  }else{
    const inserted=await db.prepare("INSERT INTO leads(name,email,phone,source,status,notes,email_consent) VALUES(?,?,?,?,?,?,?)").bind(name,email,phone,source,"new",details,optIn).run();
    leadId=inserted.meta&&inserted.meta.last_row_id;
  }
  if(leadId){
    const type=existing?"repeat_enquiry":source.replace(/-/g,"_")+"_lead";
    const contact=existing?"Submitted name: "+name+"; phone: "+phone+"; email: "+email+"; ":"";
    await db.prepare("INSERT INTO lead_activity(lead_id,activity_type,details) VALUES(?,?,?)").bind(leadId,type,contact+details).run();
    if(!await db.prepare("SELECT id FROM tasks WHERE lead_id=? AND status='open' AND title LIKE 'Call back%' LIMIT 1").bind(leadId).first())
      await db.prepare("INSERT INTO tasks(lead_id,title,due_at,status) VALUES(?,?,?,'open')").bind(leadId,("Call back "+name+(callback?" ("+callback+")":"")).slice(0,160),new Date().toISOString()).run();
  }
  return {leadId,repeatToday,flooded:Number(recent&&recent.total||0)>=20};
}
export default{async fetch(r,e){const u=new URL(r.url),origin=r.headers.get("Origin")||"";if(!ALLOWED.has(origin))return new Response("Forbidden",{status:403});const cors={"access-control-allow-origin":origin,"access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"content-type","access-control-max-age":"86400","vary":"Origin","cache-control":"no-store"};if(r.method==="OPTIONS")return new Response(null,{headers:cors});if(u.pathname==="/status"&&r.method==="GET")return new Response(JSON.stringify({allowed:countryAllowed(r)}),{headers:{...cors,"content-type":"application/json; charset=utf-8"}});if(u.pathname==="/lead"&&r.method==="POST"){if(!countryAllowed(r))return new Response("Collection unavailable",{status:403,headers:cors});const isJson=(r.headers.get("content-type")||"").toLowerCase().includes("application/json");let d;try{d=isJson?await r.json():Object.fromEntries(await r.formData())}catch{return new Response("Bad form submission",{status:400,headers:{...cors,"content-type":"text/plain; charset=utf-8"}})}const clean=(v,n)=>String(v||"").replace(/[\u0000-\u001f\u007f]/g,"").trim().slice(0,n);const name=clean(d.name,100),phoneRaw=clean(d.phone,30).replace(/\\D/g,""),phone=phoneRaw.length===11&&phoneRaw.startsWith("1")?phoneRaw.slice(1):phoneRaw,email=clean(d.email,160).toLowerCase(),zip=clean(d.zip,5),service=clean(d.service,10),context=clean(d.context,120),source=clean(d.source,30)||"rural-internet",callbackTime=clean(d.callback_time,30),callbackTimezone=clean(d.callback_timezone,30),moveDate=clean(d.move_date,10),homeType=clean(d.home_type,20),occupancy=clean(d.occupancy,20);if(name.length<2||!/^[2-9][0-9]{2}[2-9][0-9]{6}$/.test(phone)||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!/^[0-9]{5}$/.test(zip)||!["internet","tv","both","security","all"].includes(service)||!["rural-internet","moving","home-security","recommendation"].includes(source)||(moveDate&&!/^\d{4}-\d{2}-\d{2}$/.test(moveDate))||!["","house","apartment","condo"].includes(homeType)||!["","renter","owner"].includes(occupancy)||!["morning","midday","afternoon","evening","anytime",""].includes(callbackTime)||!["","ET","CT","MT","PT","AKT","HT"].includes(callbackTimezone)||(source==="recommendation"&&(!callbackTime||!callbackTimezone))||d.consent!=="yes")return new Response("Invalid lead",{status:400,headers:cors});if(!await humanVerified(e,r,d["cf-turnstile-response"]))return new Response("Verification failed. Please refresh and try again.",{status:400,headers:cors});const details=`ZIP: ${zip}; requested service: ${service}; move date: ${moveDate||"not provided"}; home type: ${homeType||"not provided"}; occupancy: ${occupancy||"not provided"}; preferred callback: ${callbackTime||"not provided"} ${callbackTimezone||""}; context: ${context||"not specified"}`;const {leadId,repeatToday,flooded}=await saveEnquiry(e.DB,{name,email,phone,source,details,marketing:d.marketing_consent==="yes",callback:`${callbackTime} ${callbackTimezone}`.trim()});const subject=`New ${source} lead — ZIP ${zip}`;
const htmlEscape=value=>String(value||"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const adminText=`New ${source} lead
Lead ID: ${leadId||"saved"}
Name: ${name}
Phone: ${phone}
Email: ${email}
ZIP: ${zip}
Service: ${service}
Move date: ${moveDate||"not provided"}
Home type: ${homeType||"not provided"}
Occupancy: ${occupancy||"not provided"}
Preferred callback: ${callbackTime||"not provided"} ${callbackTimezone||""}
Context: ${context||"not specified"}`;
const adminHtml=`<h2>New ${htmlEscape(source)} lead</h2><p><b>Lead ID:</b> ${leadId||"saved"}</p><p><b>Name:</b> ${htmlEscape(name)}</p><p><b>Phone:</b> ${htmlEscape(phone)}</p><p><b>Email:</b> ${htmlEscape(email)}</p><p><b>ZIP:</b> ${htmlEscape(zip)}</p><p><b>Service:</b> ${htmlEscape(service)}</p><p><b>Preferred callback:</b> ${htmlEscape(callbackTime||"not provided")} ${htmlEscape(callbackTimezone)}</p><p><b>Context:</b> ${htmlEscape(context||"not specified")}</p><p>Open the USCableInternet CRM to follow up.</p>`;
let notification="failed",customerEmail="not_configured";
try{
  if(flooded)throw Object.assign(new Error("Hourly alert limit"),{code:"hourly_limit"});
  const sent=await e.LEAD_NOTIFY.send({from:{email:"info@uscableinternet.com",name:"US Cable Internet"},to:"justinscott2081973@gmail.com",replyTo:"info@uscableinternet.com",subject,text:adminText,html:adminHtml});
  notification="accepted";
  await e.DB.prepare("INSERT INTO email_logs(recipient_email,recipient_name,subject,message_id,status) VALUES(?,?,?,?,?)").bind("justinscott2081973@gmail.com","US Cable Internet admin",subject,sent.messageId||null,"accepted").run().catch(()=>{});
}catch(error){
  console.error("Lead admin notification failed",error&&error.code||"unknown");
  await e.DB.prepare("INSERT INTO email_logs(recipient_email,recipient_name,subject,status) VALUES(?,?,?,?)").bind("justinscott2081973@gmail.com","US Cable Internet admin",subject,"failed").run().catch(()=>{});
  if(leadId)await e.DB.prepare("INSERT INTO lead_activity(lead_id,activity_type,details) VALUES(?,?,?)").bind(leadId,"lead_admin_email_failed",String(error&&error.code||"delivery_error")).run().catch(()=>{});
}
const customerSubject="We received your request — US Cable Internet";
const customerText=`Hi ${name},

Thank you for your interest in US Cable Internet. We have received your request and our team will review it.

Requested service: ${service}
ZIP code: ${zip}
Preferred callback: ${callbackTime||"Not specified"} ${callbackTimezone||""}

Your callback preference is not a confirmed appointment. Our team will contact you to discuss available options.

If you need immediate assistance, call 888-630-3881.

US Cable Internet
info@uscableinternet.com`;
const customerHtml=`<div style="font-family:Arial,sans-serif;line-height:1.6;color:#172033;max-width:600px;margin:auto"><h2>Thank you for your interest, ${htmlEscape(name)}.</h2><p>We have received your request and our team will review it.</p><p><b>Requested service:</b> ${htmlEscape(service)}<br><b>ZIP code:</b> ${htmlEscape(zip)}<br><b>Preferred callback:</b> ${htmlEscape(callbackTime||"Not specified")} ${htmlEscape(callbackTimezone)}</p><p>Your callback preference is not a confirmed appointment. Our team will contact you to discuss available options.</p><p>If you need immediate assistance, call <a href="tel:8886303881">888-630-3881</a>.</p><p>US Cable Internet<br><a href="mailto:info@uscableinternet.com">info@uscableinternet.com</a></p></div>`;
if(repeatToday||flooded){
  customerEmail="skipped";
}else if(e.BREVO_API_KEY){
  try{
    const response=await fetch("https://api.brevo.com/v3/smtp/email",{method:"POST",headers:{"api-key":e.BREVO_API_KEY,"accept":"application/json","content-type":"application/json"},body:JSON.stringify({sender:{name:"Cable Internet US",email:"info@uscableinternet.com"},to:[{email,name}],replyTo:{name:"Cable Internet US",email:"info@uscableinternet.com"},subject:customerSubject,textContent:customerText,htmlContent:customerHtml})});
    if(!response.ok)throw new Error("Brevo HTTP "+response.status);
    const sent=await response.json().catch(()=>({}));
    customerEmail="accepted";
    await e.DB.prepare("INSERT INTO email_logs(recipient_email,recipient_name,subject,message_id,status) VALUES(?,?,?,?,?)").bind(email,name,customerSubject,sent.messageId||null,"accepted").run().catch(()=>{});
  }catch(error){
    customerEmail="failed";
    console.error("Lead confirmation email failed",error&&error.message||"unknown");
    await e.DB.prepare("INSERT INTO email_logs(recipient_email,recipient_name,subject,status) VALUES(?,?,?,?)").bind(email,name,customerSubject,"failed").run().catch(()=>{});
  }
}else{
  await e.DB.prepare("INSERT INTO email_logs(recipient_email,recipient_name,subject,status) VALUES(?,?,?,?)").bind(email,name,customerSubject,"not_configured").run().catch(()=>{});
}
return isJson?new Response(JSON.stringify({ok:true,email_notification:notification,customer_email:customerEmail}),{headers:{...cors,"content-type":"application/json; charset=utf-8"}}):new Response("<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Request received | US Cable Internet</title><body style=\"font:16px/1.6 Arial,sans-serif;max-width:620px;margin:12vh auto;padding:24px;color:#172033\"><h1>Thank you. Your request has been received.</h1><p>Our team will review your request. Your preferred callback time is not a confirmed appointment.</p><p><a href=\"https://uscableinternet.com/\">Return to US Cable Internet</a></p></body></html>",{headers:{...cors,"content-type":"text/html; charset=utf-8"}})}if(u.pathname!=="/event"||r.method!=="POST")return new Response("Not found",{status:404,headers:cors});if(!countryAllowed(r))return new Response("Collection unavailable",{status:403,headers:cors});let d;try{d=await r.json()}catch{return new Response("Bad JSON",{status:400,headers:cors})}const sid=String(d.session_id||""),path=String(d.page_path||""),type=String(d.event_type||"page_view");if(!/^[a-f0-9-]{20,64}$/i.test(sid)||!/^\/[a-zA-Z0-9/_~.%+-]{0,180}$/.test(path)||!["page_view","heartbeat","provider_click","phone_click","address_checker_click","address_check_start","address_check_home_submit","address_check_submit","email_click","address_check_results","address_check_error","rural_lead_submit","affiliate_click"].includes(type))return new Response("Invalid event",{status:400,headers:cors});let ref="";if(type==="page_view"){try{const candidate=String(d.referrer_host||"").trim().toLowerCase();if(candidate&&candidate.length<=180&&/^[a-z0-9.-]+$/.test(candidate)){const parsed=new URL("https://"+candidate);const host=parsed.hostname.toLowerCase();if(host!=="uscableinternet.com"&&host!=="www.uscableinternet.com"&&host===candidate)ref=host}}catch{}}try{if(type==="heartbeat"){await e.DB.prepare("UPDATE visitor_sessions SET current_path=?,last_seen=CURRENT_TIMESTAMP WHERE session_id=?").bind(path,sid).run()}else{const location=locationFor(r);await e.DB.prepare("INSERT INTO visitor_sessions(session_id,current_path,last_seen,page_views,city,region,postal_code) VALUES(?,?,CURRENT_TIMESTAMP,?,?,?,?) ON CONFLICT(session_id) DO UPDATE SET current_path=excluded.current_path,last_seen=CURRENT_TIMESTAMP,page_views=visitor_sessions.page_views+excluded.page_views,city=COALESCE(excluded.city,visitor_sessions.city),region=COALESCE(excluded.region,visitor_sessions.region),postal_code=COALESCE(excluded.postal_code,visitor_sessions.postal_code)").bind(sid,path,type==="page_view"?1:0,location.city,location.region,location.postalCode).run();await e.DB.prepare("INSERT INTO visitor_events(session_id,event_type,page_path,referrer_host) VALUES(?,?,?,?)").bind(sid,type,path,ref||null).run()}return new Response("ok",{headers:{...cors}})}catch(error){const detail=String(error&&error.message||error);const quota=/free tier daily row read limit|exceeded.*row read/i.test(detail);console.error("Visitor event storage failed",quota?"d1_read_quota":"database_error");return new Response(JSON.stringify({ok:false,error:quota?"collection_quota_exceeded":"collection_unavailable"}),{status:503,headers:{...cors,"content-type":"application/json; charset=utf-8"}})}}};