import { cleanText } from "./shared.mjs";
export async function brevoCampaignRequest(env, path) {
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

export async function brevoApiRequest(env, path, method="GET", data=null) {
  if(!env.BREVO_API_KEY)return {error:"Brevo is not configured.",status:503};
  let response,payload={};
  for(let attempt=0;attempt<4;attempt++){
    try{
      response=await fetch("https://api.brevo.com/v3/"+path,{
        method,
        headers:{"api-key":env.BREVO_API_KEY,"accept":"application/json",...(data?{"content-type":"application/json"}:{})},
        ...(data?{body:JSON.stringify(data)}:{}),
        signal:AbortSignal.timeout(20000)
      });
      payload=await response.json().catch(()=>({}));
    }catch{
      if(attempt===3)return {error:"Brevo could not be reached after 4 attempts. Please retry the sync.",status:502};
      await new Promise(resolve=>setTimeout(resolve,500*Math.pow(2,attempt)));
      continue;
    }
    if(response.ok)return {payload,status:response.status};
    const retryable=response.status===429||response.status>=500;
    if(retryable&&attempt<3){
      const retryAfter=Number(response.headers.get("retry-after"));
      const delay=Number.isFinite(retryAfter)&&retryAfter>0
        ?Math.min(8000,retryAfter*1000)
        :Math.min(8000,500*Math.pow(2,attempt));
      await new Promise(resolve=>setTimeout(resolve,delay));
      continue;
    }
    return {error:response.status===401||response.status===403?"Brevo authorization failed. Reconnect the Brevo integration.":cleanText(payload.message||payload.code||"Brevo rejected the request.",220),status:response.status};
  }
  return {error:"Brevo request could not be completed.",status:502};
}
function campaignEscape(value){
  return String(value||"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
}
export function crmCampaignHtml(message,buttonText,buttonUrl){
  const paragraphs=String(message).replace(/\r\n?/g,"\n").split(/\n{2,}/).map(p=>"<p style=\"margin:0 0 16px;line-height:1.65\">"+campaignEscape(p).replace(/\n/g,"<br>")+"</p>").join("");
  const button=buttonUrl?"<p style=\"margin:24px 0\"><a href=\""+campaignEscape(buttonUrl)+"\" style=\"display:inline-block;background:#2458c6;color:#fff;text-decoration:none;padding:13px 22px;border-radius:7px;font-weight:700\">"+campaignEscape(buttonText||"Learn more")+"</a></p>":"";
  return "<!doctype html><html><body style=\"margin:0;padding:28px 16px;background:#f4f7fb;font-family:Arial,sans-serif;color:#24344f\"><div style=\"max-width:620px;margin:auto;background:#fff;padding:30px;border-radius:12px\"><div style=\"font-size:18px;font-weight:700;margin-bottom:24px\">US Cable Internet</div>"+paragraphs+button+"</div></body></html>";
}

