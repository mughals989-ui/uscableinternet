(function(){
  "use strict";
  var tab=document.querySelector('[data-tab-button="ai"]'),form=document.getElementById("crmAiForm"),input=document.getElementById("crmAiPrompt"),messages=document.getElementById("crmAiMessages"),status=document.getElementById("crmAiStatus"),send=document.getElementById("crmAiSend");
  if(!tab||!form||!input||!messages)return;
  var history=[];
  function addMessage(text,who){var item=document.createElement("div");item.className="crm-ai-message "+(who==="user"?"crm-ai-user":"crm-ai-assistant");item.textContent=text;messages.appendChild(item);messages.scrollTop=messages.scrollHeight;}
  form.addEventListener("submit",async function(event){
    event.preventDefault();var message=input.value.trim();if(!message)return;
    addMessage(message,"user");input.value="";send.disabled=true;status.textContent="Gemini is reviewing the CRM summary…";
    try{
      var response=await fetch("/admin/stats/api/ai/assistant",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({message:message,history:history.slice(-8)})});
      var data=await response.json().catch(function(){return {};});if(!response.ok)throw new Error(data.error||"Gemini request failed.");
      addMessage(data.answer,"assistant");history.push({role:"user",text:message},{role:"model",text:data.answer});history=history.slice(-8);status.textContent="Connected to Gemini · Read-only CRM access.";
    }catch(error){addMessage(error.message||"Unable to reach Gemini.","assistant");status.textContent="Check the connection and try again.";}
    finally{send.disabled=false;input.focus();}
  });
})();