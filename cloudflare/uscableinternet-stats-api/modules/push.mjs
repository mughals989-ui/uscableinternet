import { VAPID_PUBLIC_KEY } from "./shared.mjs";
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
export async function pushNotify(env,payload){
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

