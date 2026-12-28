import { cleanText } from "./shared.mjs";
function decodeMailPart(body,encoding){
  if(encoding==="base64"){try{const b=atob(body.replace(/\s/g,""));return new TextDecoder().decode(Uint8Array.from(b,c=>c.charCodeAt(0)));}catch{return "";}}
  if(encoding==="quoted-printable"){const bytes=[];for(let i=0;i<body.length;i++){if(body[i]==="="&&body[i+1]==="\r"&&body[i+2]==="\n"){i+=2;continue;}if(body[i]==="="&&/^[0-9a-f]{2}$/i.test(body.slice(i+1,i+3))){bytes.push(parseInt(body.slice(i+1,i+3),16));i+=2;}else bytes.push(body.charCodeAt(i)&255);}return new TextDecoder().decode(new Uint8Array(bytes));}
  return body;
}
export function decodeMailHeader(v){return String(v||"").replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi,(_,cs,k,d)=>{try{return k.toLowerCase()==="b"?decodeMailPart(d,"base64"):decodeMailPart(d.replace(/_/g," "),"quoted-printable");}catch{return d;}}).replace(/\r?\n[ \t]+/g," ").trim();}
export function parseMailPart(raw,depth=0){
  if(depth>5)return {text:"",html:"",attachments:0};
  const n=raw.search(/\r?\n\r?\n/);if(n<0)return {text:"",html:"",attachments:0};
  const h=raw.slice(0,n),b=raw.slice(n).replace(/^\r?\n\r?\n/,"");
  const get=k=>{const m=h.match(new RegExp("(?:^|\\r?\\n)"+k+":\\s*([^\\r\\n]*(?:\\r?\\n[ \\t][^\\r\\n]*)*)","i"));return m?m[1].replace(/\r?\n[ \t]+/g," ").trim():"";};
  const type=get("content-type")||"text/plain",enc=(get("content-transfer-encoding")||"").toLowerCase(),disp=get("content-disposition")||"";
  const boundary=(type.match(/boundary="?([^";]+)"?/i)||[])[1];
  if(/attachment/i.test(disp)||/filename=/i.test(disp))return {text:"",html:"",attachments:1};
  if(/^multipart\//i.test(type)&&boundary){let text="",html="",attachments=0;for(const part of b.split("--"+boundary).filter(x=>x.trim()&&!/^--\s*$/.test(x.trim()))){const p=parseMailPart(part.replace(/^\r?\n/,"").replace(/\r?\n$/,""),depth+1);if(!text&&p.text)text=p.text;if(!html&&p.html)html=p.html;attachments+=p.attachments;}return {text,html,attachments};}
  const decoded=decodeMailPart(b.trimEnd(),enc);
  return /^text\/html/i.test(type)?{text:"",html:decoded,attachments:0}:/^text\/plain/i.test(type)?{text:decoded,html:"",attachments:0}:{text:"",html:"",attachments:0};
}
export function mailHtmlToText(v){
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
export async function sendCrmEmail(env,db,o){
  if(!env.BREVO_API_KEY)return {error:"Email sending is not configured.",status:503};
  const html=o.message.split("\n").map(x=>"<p>"+x.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")+"</p>").join("");
  const headers={};if(o.parent&&o.parent.message_id){headers["In-Reply-To"]=o.parent.message_id;const refs=[o.parent.references_header,o.parent.message_id].filter(Boolean).join(" ").slice(-900);if(refs)headers.References=refs;}
  let response;try{response=await fetch("https://api.brevo.com/v3/smtp/email",{method:"POST",headers:{"api-key":env.BREVO_API_KEY,"accept":"application/json","content-type":"application/json"},body:JSON.stringify({sender:{name:"Cable Internet US",email:"info@uscableinternet.com"},to:[{email:o.recipient,...(o.recipientName?{name:o.recipientName}:{})}],replyTo:{email:"info@uscableinternet.com",name:"Cable Internet US"},...(Object.keys(headers).length?{headers}:{}),subject:o.subject,textContent:o.message,htmlContent:html}),signal:AbortSignal.timeout(15000)});}catch{return {error:"Brevo could not be reached. Check CRM history before retrying.",status:502};}
  if(!response.ok){const detail=await response.text().catch(()=>"");return {error:"Brevo did not accept this email request.",detail:detail.slice(0,300),status:502};}
  const result=await response.json().catch(()=>({})),messageId=cleanText(result.messageId,180),threadId=o.parent?(o.parent.thread_id||o.parent.message_id||String(o.parent.id)):messageId;
  try {
    await db.batch([
      db.prepare("INSERT INTO email_logs(recipient_email,recipient_name,subject,message_id,status) VALUES(?,?,?,?,'accepted')").bind(o.recipient,o.recipientName||null,o.subject,messageId),
      db.prepare("INSERT INTO email_messages(direction,sender_email,recipient_email,subject,body_text,message_id,in_reply_to,references_header,thread_id,status,is_read,sent_at,mailbox_folder) VALUES('outbound','info@uscableinternet.com',?,?,?,?,?,?,?,'accepted',1,CURRENT_TIMESTAMP,'sent')").bind(o.recipient,o.subject,o.message,messageId,o.parent&&o.parent.message_id||null,headers.References||null,threadId)
    ]);
    return {ok:true,message_id:messageId,history_saved:true};
  } catch {
    return {ok:true,message_id:messageId,history_saved:false,warning:"Brevo accepted the email, but CRM history could not be saved. Check delivery before retrying."};
  }
}


