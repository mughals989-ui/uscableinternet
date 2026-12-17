/* Install support for the private USCableInternet CRM PWA. */
(function(){
  "use strict";
  var button=document.getElementById("crmInstallApp");
  if(!button)return;
  var deferredPrompt=null;
  var isStandalone=window.matchMedia("(display-mode: standalone)").matches||window.navigator.standalone===true;
  if(isStandalone){button.hidden=true;}
  else if(/iPhone|iPad|iPod/i.test(navigator.userAgent)){button.hidden=false;button.textContent="Add CRM to Home Screen";}
  window.addEventListener("beforeinstallprompt",function(event){
    event.preventDefault();deferredPrompt=event;button.hidden=false;button.textContent="Install CRM app";
  });
  button.addEventListener("click",async function(){
    if(/iPhone|iPad|iPod/i.test(navigator.userAgent)&&!deferredPrompt){
      window.alert("To install the CRM on iPhone or iPad: open this page in Safari, tap Share, then choose Add to Home Screen. Open the new Home Screen icon to use the app.");
      return;
    }
    if(!deferredPrompt){window.alert("To install the CRM, open your browser menu and choose Install app or Add to Home Screen.");return;}
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt=null;button.hidden=true;
  });
  if("serviceWorker" in navigator&&window.isSecureContext){
    window.addEventListener("load",function(){
      navigator.serviceWorker.register("/admin/stats/sw.js",{scope:"/admin/stats/"}).catch(function(){});
    });
  }
})();
