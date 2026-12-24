(function(){
  "use strict";
  const form=document.getElementById("crmAiForm");
  const prompt=document.getElementById("crmAiPrompt");
  const messages=document.getElementById("crmAiMessages");
  const send=document.getElementById("crmAiSend");
  const status=document.getElementById("crmAiStatus");
  if(!form||!prompt||!messages||!send||!status)return;
  const history=[];
  let pending=null;
  const addHistory=(role,text)=>{history.push({role,text:String(text||"").slice(0,1200)});while(history.length>8)history.shift();};
  function bubble(role,text){
    const item=document.createElement("div");
    item.className="crm-ai-message "+(role==="user"?"crm-ai-user":"crm-ai-assistant");
    item.textContent=String(text||"");
    messages.appendChild(item);
    messages.scrollTop=messages.scrollHeight;
    return item;
  }
  function actionPreview(data){
    pending=data.confirm_id;
    const wrap=document.createElement("div");
    wrap.className="crm-ai-message crm-ai-assistant";
    const heading=document.createElement("strong");heading.textContent="Confirmation required";
    const detail=document.createElement("p");detail.textContent="Review the exact action below. It will not run until you confirm.";
    const pre=document.createElement("pre");pre.className="crm-ai-action-preview";pre.textContent=JSON.stringify(data.preview||{},null,2);
    const controls=document.createElement("div");controls.className="crm-ai-action-controls";
    const confirm=document.createElement("button");confirm.type="button";confirm.className="crm-primary";confirm.textContent="Confirm and execute";
    const cancel=document.createElement("button");cancel.type="button";cancel.textContent="Cancel";
    confirm.addEventListener("click",()=>confirmAction(confirm,wrap));
    cancel.addEventListener("click",()=>{pending=null;wrap.remove();status.textContent="Action cancelled. Nothing was changed.";});
    controls.append(confirm,cancel);wrap.append(heading,detail,pre,controls);messages.appendChild(wrap);messages.scrollTop=messages.scrollHeight;
  }
  async function api(body){
    const response=await fetch("/admin/stats/api/ai/assistant",{
      method:"POST",credentials:"same-origin",cache:"no-store",
      headers:{"content-type":"application/json",Accept:"application/json"},body:JSON.stringify(body)
    });
    const data=await response.json().catch(()=>({error:"The CRM returned an unreadable response."}));
    if(!response.ok)throw new Error(data.error||"Gemini request failed ("+response.status+").");
    return data;
  }
  async function confirmAction(button,wrap){
    if(!pending)return;
    button.disabled=true;status.textContent="Executing the confirmed CRM action…";
    try{
      const data=await api({confirm_id:pending});pending=null;wrap.remove();
      const answer=data.answer||"The confirmed action completed.";
      bubble("assistant",answer);addHistory("model",answer);status.textContent="CRM action completed.";
    }catch(error){button.disabled=false;status.textContent=error.message;}
  }
  form.addEventListener("submit",async event=>{
    event.preventDefault();
    const message=prompt.value.trim();
    if(!message||send.disabled||pending)return;
    bubble("user",message);addHistory("user",message);prompt.value="";send.disabled=true;status.textContent="Gemini is checking the CRM…";
    try{
      const data=await api({message,history:history.slice(0,-1)});
      if(data.answer){bubble("assistant",data.answer);addHistory("model",data.answer);}
      if(data.requires_confirmation&&data.confirm_id)actionPreview(data);
      status.textContent=data.requires_confirmation?"Waiting for your confirmation.":"Connected to the CRM.";
    }catch(error){bubble("assistant",error.message);status.textContent=error.message;}
    finally{send.disabled=false;prompt.focus();}
  });
})();