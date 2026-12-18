/* Installable CRM push alerts for incoming email and website chat. */
(function(){
"use strict";
var button=document.getElementById("crmEnablePush"),testButton=document.getElementById("crmTestPush"),status=document.getElementById("crmPushNotificationStatus");
if(!button||!status)return;
function decodeKey(value){var s=atob(value.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-value.length%4)%4));return Uint8Array.from(s,function(c){return c.charCodeAt(0);});}
async function request(url,options){var response=await fetch(url,Object.assign({credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json","Accept":"application/json"}},options||{}));var data=await response.json().catch(function(){return {};});if(!response.ok)throw new Error(data.error||"Push setup failed.");return data;}
async function setup(){
if(!("serviceWorker" in navigator)||!("PushManager" in window)||!("Notification" in window)){status.textContent="This browser does not support background push.";return;}
if(!window.isSecureContext){status.textContent="Push requires a secure HTTPS connection.";return;}
button.disabled=true;button.textContent="Setting up…";
try{
var permission=await Notification.requestPermission();if(permission!=="granted")throw new Error("Allow notifications to continue.");
var cfg=await request("/admin/stats/api/push/config");if(!cfg.publicKey)throw new Error("Push keys are not configured on the server yet.");
var registration=await navigator.serviceWorker.register("/admin/stats/sw.js",{scope:"/admin/stats/"});
await navigator.serviceWorker.ready;
var subscription=await registration.pushManager.getSubscription();
if(!subscription)subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decodeKey(cfg.publicKey)});
await request("/admin/stats/api/push/subscriptions",{method:"POST",body:JSON.stringify(subscription.toJSON())});
button.textContent="Phone push enabled";status.textContent="Background alerts are enabled on this device.";if(testButton)testButton.disabled=false;
}catch(error){button.disabled=false;button.textContent="Enable phone push";status.textContent=error.message||"Could not enable phone push.";}
}
button.addEventListener("click",setup);
if(testButton){testButton.disabled=true;testButton.addEventListener("click",async function(){testButton.disabled=true;status.textContent="Sending a test alert…";try{var result=await request("/admin/stats/api/push/test",{method:"POST",body:"{}"});if(result.sent>0)status.textContent="Test sent to "+result.sent+" device(s). Check your phone notification tray.";else{var details=(result.devices||[]).map(function(device,index){var outcome=device.status?"HTTP "+device.status:(device.detail||"request failed");return "Device "+(index+1)+" ("+device.host+"): "+outcome+(device.expired?" — expired subscription removed":"");});status.textContent="Push reached "+result.attempted+" device(s): "+result.sent+" accepted, "+result.failed+" failed."+(details.length?" "+details.join(" | "):"")+(result.configured===false?" VAPID private key is missing.":"");} }catch(error){status.textContent=error.message||"Test alert failed.";}finally{testButton.disabled=false;}});}
if("serviceWorker" in navigator&&"PushManager" in window)navigator.serviceWorker.getRegistration("/admin/stats/").then(async function(reg){
if(!reg)return null;
var sub=await reg.pushManager.getSubscription();
if(!sub)return null;
/* A browser subscription alone is not enough: re-register it with the CRM
   so the server can actually send notifications to this device. */
try{
var cfg=await request("/admin/stats/api/push/config");
if(!cfg.publicKey)throw new Error("Push keys are not configured on the server yet.");
await request("/admin/stats/api/push/subscriptions",{method:"POST",body:JSON.stringify(sub.toJSON())});
button.textContent="Phone push enabled";button.disabled=true;status.textContent="This phone is registered for background alerts.";if(testButton)testButton.disabled=false;
}catch(error){
button.disabled=false;button.textContent="Reconnect phone push";if(testButton)testButton.disabled=true;
status.textContent="This browser has a push subscription, but the CRM did not save it. Tap to reconnect. "+(error.message||"");
}
}).catch(function(){button.disabled=false;button.textContent="Enable phone push";status.textContent="Could not verify this phone's push registration. Tap to reconnect.";});
})();
