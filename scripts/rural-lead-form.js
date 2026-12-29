/* Rural lead capture: submits only after explicit consent. */
(function(){
  document.addEventListener("click",function(event){
    const link=event.target.closest('a[href^="tel:"]');
    if(link){if(typeof gtag==="function")gtag("event","phone_click",{link_url:link.href});if(window.dataLayer)window.dataLayer.push({event:"rural_phone_click"});}
    const affiliate=event.target.closest('a[data-affiliate="true"]');
    if(affiliate){if(typeof gtag==="function")gtag("event","affiliate_click",{link_url:affiliate.href,provider_button:true});if(window.dataLayer)window.dataLayer.push({event:"rural_affiliate_click"});}
    const provider=event.target.closest('a[data-provider-button="true"]');
    if(provider){if(typeof gtag==="function")gtag("event","provider_button_click",{link_url:provider.href,link_type:"official"});if(window.dataLayer)window.dataLayer.push({event:"provider_button_click"});}
  });
  document.addEventListener("submit",async function(event){
    const form=event.target;
    if(!form.matches("[data-rural-lead]")) return;
    event.preventDefault();
    const status=form.querySelector('[role="status"]');
    const button=form.querySelector('button[type="submit"]');
    const data=Object.fromEntries(new FormData(form).entries());
    if(data.consent!=="yes"){status.textContent="Please confirm contact permission.";return;}
    button.disabled=true; status.textContent="Sending your request…";
    try{
      const response=await fetch("https://collect.uscableinternet.com/lead",{
        method:"POST",mode:"cors",credentials:"omit",
        headers:{"content-type":"application/json"},
        body:JSON.stringify(data)
      });
      const responseText=await response.text();
      let result={};
      try{result=responseText?JSON.parse(responseText):{};}catch{}
      if(!response.ok){ throw new Error("Submission failed ("+response.status+")"+(responseText?": "+responseText.slice(0,160):"")); }
      form.reset();
      status.textContent=result.customer_email==="accepted"
        ?"Thank you. Your request has been received. A confirmation email has been sent."
        :"Thank you. Your request has been received. Our team will follow up. If you do not receive a confirmation email, please call 888-630-3881.";
      if(typeof gtag==="function") gtag("event","generate_lead",{form_name:data.source||"rural_internet_lead",lead_context:data.context||""});
      if(window.dataLayer) window.dataLayer.push({event:"rural_lead_submit",lead_context:data.context||"",form_source:data.source||"rural-internet"});
      if(data.source==="moving"&&window.dataLayer)window.dataLayer.push({event:"moving_lead_submit",lead_context:data.context||""});
      if(data.source==="home-security"&&window.dataLayer)window.dataLayer.push({event:"security_lead_submit",lead_context:data.context||""});
      if(typeof window.uciCrmEvent==="function") window.uciCrmEvent("rural_lead_submit");
    }catch(error){status.textContent=(error&&error.message?error.message:"We could not submit your request.")+" Please call 888-630-3881 if you need immediate help."; }
    finally{button.disabled=false;}
  });
})();
