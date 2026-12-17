"use strict";
self.addEventListener("push",function(event){
var data={};try{data=event.data?event.data.json():{};}catch(e){data={title:"US Cable Internet CRM",body:event.data?event.data.text():"New activity"};}
event.waitUntil(self.registration.showNotification(data.title||"US Cable Internet CRM",{body:data.body||"New customer activity",icon:"/favicon.svg",badge:"/favicon.svg",tag:"uci-crm-"+Date.now(),data:{url:data.url||"/admin/stats/"},renotify:false}));
});
self.addEventListener("notificationclick",function(event){
event.notification.close();var target=new URL(event.notification.data&&event.notification.data.url||"/admin/stats/",self.location.origin).href;
event.waitUntil(clients.matchAll({type:"window",includeUncontrolled:true}).then(function(list){for(var i=0;i<list.length;i++){if(new URL(list[i].url).origin===self.location.origin){list[i].navigate(target);return list[i].focus();}}return clients.openWindow(target);}));
});
self.addEventListener("pushsubscriptionchange",function(event){event.waitUntil(self.registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:undefined}).catch(function(){}));});
