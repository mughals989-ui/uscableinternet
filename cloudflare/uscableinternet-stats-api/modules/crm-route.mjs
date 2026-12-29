import { json, CRM_STATUSES, CRM_PRIORITIES, cleanText, validDate } from "./shared.mjs";
import { sendCrmEmail } from "./mail.mjs";
import { pushNotify } from "./push.mjs";
import { brevoCampaignRequest, brevoApiRequest, crmCampaignHtml } from "./brevo.mjs";
import { campaignQueueRoute } from "./campaign-queue.mjs";

async function syncCrmEmailList(env,db,list,contacts){
  let brevoListId=Number(list.brevo_list_id)||0;
  if(!brevoListId){
    const folderResult=await brevoApiRequest(env,"contacts/folders?limit=50&offset=0");
    if(folderResult.error)return {error:folderResult.error,status:folderResult.status};
    const folders=folderResult.payload.folders||[];
    if(!folders.length)return {error:"No Brevo contact folder is available. Create a folder in Brevo, then retry.",status:503};
    const created=await brevoApiRequest(env,"contacts/lists","POST",{name:"CRM - "+list.name,folderId:Number(folders[0].id)});
    if(created.error)return {error:created.error,status:created.status};
    brevoListId=Number(created.payload.id)||0;
    if(!brevoListId)return {error:"Brevo did not return a contact-list ID.",status:502};
    await db.prepare("UPDATE email_lists SET brevo_list_id=? WHERE id=?").bind(brevoListId,list.id).run();
  }
  let synced=0,suppressed=0,failed=0;
  const failureSamples=[];
  for(let i=0;i<contacts.length;i+=4){
    const chunk=contacts.slice(i,i+4);
    const outcomes=await Promise.all(chunk.map(async contact=>{
      const localSuppression=await db.prepare("SELECT email FROM email_unsubscribes WHERE email=? COLLATE NOCASE").bind(contact.email).first();
      if(localSuppression)return {suppressed:true};
      const key=encodeURIComponent(contact.email);
      const existing=await brevoApiRequest(env,"contacts/"+key);
      if(existing.error&&existing.status!==404)return {error:existing.error,status:existing.status};
      if(existing.payload&&existing.payload.emailBlacklisted)return {suppressed:true};
      const parts=(contact.name||"").trim().split(/\s+/),attributes={};
      if(parts[0])attributes.FIRSTNAME=parts[0];
      if(parts.length>1)attributes.LASTNAME=parts.slice(1).join(" ");
      const saved=existing.payload
        ?await brevoApiRequest(env,"contacts/"+key,"PUT",{attributes,listIdsToAdd:[brevoListId]})
        :await brevoApiRequest(env,"contacts","POST",{email:contact.email,attributes,listIds:[brevoListId]});
      return saved.error?{error:saved.error,status:saved.status}:{synced:true};
    }));
    for(const outcome of outcomes){
      if(outcome.synced)synced++;
      else if(outcome.suppressed)suppressed++;
      else{failed++;if(failureSamples.length<3)failureSamples.push({status:outcome.status||0,message:cleanText(outcome.error||"Brevo rejected this contact.",180)});}
    }
  }
  return {synced,suppressed,failed,brevo_list_id:brevoListId,failure_samples:failureSamples};
}

export async function crmRoute(request, env, url) {
  const db=env.DB,path=url.pathname,method=request.method;
  const idMatch=path.match(/^\/admin\/stats\/api\/leads\/(\d+)(?:\/(activity|restore))?$/);
  const taskMatch=path.match(/^\/admin\/stats\/api\/tasks\/(\d+)$/);
  const moneyCents=value=>{if(value==null||value==="")return 0;const amount=Number(value);if(!Number.isFinite(amount)||amount<0||amount>100000000)return undefined;return Math.round(amount*100);};
  const body=async()=>{const limit=(path==="/admin/stats/api/leads/import"||path==="/admin/stats/api/email-lists/import")?500000:20000;if(Number(request.headers.get("content-length")||0)>limit)throw new Error("Request too large.");try{return await request.json();}catch{throw new Error("Invalid JSON body.");}};
  const queueResponse=await campaignQueueRoute(request,env,url);if(queueResponse)return queueResponse;

  if(path==="/admin/stats/api/push/config"&&method==="GET")return json({publicKey:env.VAPID_PUBLIC_KEY||VAPID_PUBLIC_KEY});
  if(path==="/admin/stats/api/push/test"&&method==="POST"){const result=await pushNotify(env,{title:"US Cable CRM test alert",body:"Your phone push notifications are connected.",url:"/admin/stats/"});return json({ok:result.sent>0,...result},result.configured?200:503);}
  if(path==="/admin/stats/api/push/subscriptions"&&method==="POST"){
    const b=await body(),endpoint=String(b.endpoint||""),p256dh=String(b.keys&&b.keys.p256dh||""),auth=String(b.keys&&b.keys.auth||"");
    let parsed;try{parsed=new URL(endpoint);}catch{return json({error:"Invalid push endpoint."},400);}
    if(parsed.protocol!=="https:"||endpoint.length>2048||p256dh.length>200||auth.length>100)return json({error:"Invalid push subscription."},400);
    await db.prepare("INSERT INTO push_subscriptions(endpoint,p256dh,auth,created_at) VALUES(?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(endpoint) DO UPDATE SET p256dh=excluded.p256dh,auth=excluded.auth").bind(endpoint,p256dh,auth).run();
    return json({ok:true});
  }
  if(path==="/admin/stats/api/push/subscriptions"&&method==="DELETE"){
    const b=await body(),endpoint=String(b.endpoint||"");if(!endpoint||endpoint.length>2048)return json({error:"Invalid endpoint."},400);
    await db.prepare("DELETE FROM push_subscriptions WHERE endpoint=?").bind(endpoint).run();return json({ok:true});
  }
  const chatConversationMatch=path.match(/^\/admin\/stats\/api\/chat\/conversations\/([0-9a-f-]{36})(?:\/(messages|reply|read|status|delete))?$/i);
  if(path==="/admin/stats/api/chat/conversations"&&method==="GET"){
    const status=cleanText(url.searchParams.get("status"),10)||"open";
    if(!["open","closed","all"].includes(status))return json({error:"Invalid conversation filter."},400);
    const result=await db.prepare("SELECT id,visitor_name,visitor_email,status,unread_for_admin,last_message,last_sender,last_message_at,created_at FROM chat_conversations "+(status==="all"?"":"WHERE status=? ")+"ORDER BY last_message_at DESC LIMIT 20").bind(...(status==="all"?[]:[status])).all();
    return json({conversations:result.results||[]});
  }
  if(chatConversationMatch){
    const conversationId=chatConversationMatch[1],action=chatConversationMatch[2]||"";
    if(action==="messages"&&method==="GET"){
      const after=Math.max(0,Number.parseInt(url.searchParams.get("after")||"0",10)||0);
      const result=await db.prepare("SELECT c.visitor_name,c.visitor_email,c.status,m.id,m.sender,m.message,m.created_at FROM chat_conversations c LEFT JOIN chat_messages m ON m.conversation_id=c.id AND m.id>? WHERE c.id=? ORDER BY m.id ASC LIMIT 100").bind(after,conversationId).all();
      const rows=result.results||[];
      if(!rows.length)return json({error:"Conversation not found."},404);
      return json({conversation:{visitor_name:rows[0].visitor_name,visitor_email:rows[0].visitor_email,status:rows[0].status},messages:rows.filter(row=>row.id!==null).map(row=>({id:row.id,sender:row.sender,message:row.message,created_at:row.created_at}))});
    }
    if(action==="read"&&method==="POST"){
      await db.prepare("UPDATE chat_conversations SET unread_for_admin=0,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(conversationId).run();
      return json({ok:true});
    }
    if(action==="reply"&&method==="POST"){
      const b=await body(),message=cleanText(b.message,2000);
      if(!message)return json({error:"Reply cannot be empty."},400);
      const exists=await db.prepare("SELECT id FROM chat_conversations WHERE id=?").bind(conversationId).first();
      if(!exists)return json({error:"Conversation not found."},404);
      const saved=await db.prepare("INSERT INTO chat_messages (conversation_id,sender,message) VALUES (?,'admin',?)").bind(conversationId,message).run();
      await db.prepare("UPDATE chat_conversations SET last_message=?,last_sender='admin',unread_for_admin=0,last_message_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(message,conversationId).run();
      return json({ok:true,message:{id:saved.meta&&saved.meta.last_row_id||0,sender:"admin",message,created_at:new Date().toISOString()}},201);
    }
    if(action==="delete"&&method==="DELETE"){
      const existing=await db.prepare("SELECT id FROM chat_conversations WHERE id=?").bind(conversationId).first();
      if(!existing)return json({error:"Conversation not found."},404);
      await db.batch([
        db.prepare("DELETE FROM chat_messages WHERE conversation_id=?").bind(conversationId),
        db.prepare("DELETE FROM chat_conversations WHERE id=?").bind(conversationId)
      ]);
      return json({ok:true,deleted:true});
    }
    if(action==="status"&&method==="PATCH"){
      const b=await body();
      if(!["open","closed"].includes(b.status))return json({error:"Invalid conversation status."},400);
      const updated=await db.prepare("UPDATE chat_conversations SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(b.status,conversationId).run();
      if(!updated.meta||updated.meta.changes!==1)return json({error:"Conversation not found."},404);
      return json({ok:true,status:b.status});
    }
  }

  if(path==="/admin/stats/api/email-unsubscribe"&&method==="POST"){
    const b=await body(),email=cleanText(b.email,254)?.toLowerCase();
    if(b.confirm!==true)return json({error:"Explicit unsubscribe confirmation is required."},400);
    if(!email||!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email))return json({error:"Enter one valid email address."},400);
    const key=encodeURIComponent(email),existing=await brevoApiRequest(env,"contacts/"+key);
    if(existing.error&&existing.status!==404)return json({error:existing.error},existing.status||502);
    if(existing.payload&&!existing.payload.emailBlacklisted){
      const updated=await brevoApiRequest(env,"contacts/"+key,"PUT",{emailBlacklisted:true});
      if(updated.error)return json({error:updated.error},updated.status||502);
    }
    await db.batch([
      db.prepare("INSERT OR IGNORE INTO email_unsubscribes(email,source) VALUES(?,?)").bind(email,cleanText(b.source,80)||"CRM"),
      db.prepare("UPDATE leads SET email_consent=0,updated_at=CURRENT_TIMESTAMP WHERE lower(trim(email))=?").bind(email),
      db.prepare("DELETE FROM email_list_contacts WHERE lower(trim(email))=?").bind(email),
      db.prepare("UPDATE crm_campaign_recipients SET status='suppressed',last_error='Contact unsubscribed before send',updated_at=CURRENT_TIMESTAMP WHERE lower(trim(email))=? AND status='pending'").bind(email),
      db.prepare("UPDATE crm_campaign_jobs SET suppressed_count=(SELECT COUNT(*) FROM crm_campaign_recipients r WHERE r.campaign_job_id=crm_campaign_jobs.id AND r.status='suppressed'),updated_at=CURRENT_TIMESTAMP WHERE id IN (SELECT campaign_job_id FROM crm_campaign_recipients WHERE lower(trim(email))=?)").bind(email)
    ]);
    return json({ok:true,unsubscribed:true,email,brevo_suppressed:!!existing.payload});
  }
  if(path==="/admin/stats/api/email-lists"&&method==="GET"){
    const result=await db.prepare("SELECT l.id,l.name,l.created_at,l.brevo_list_id,COUNT(c.id) AS contacts FROM email_lists l LEFT JOIN email_list_contacts c ON c.list_id=l.id GROUP BY l.id ORDER BY l.created_at DESC,l.id DESC").all();
    return json({lists:result.results||[]});
  }
  if(path==="/admin/stats/api/email-lists/import"&&method==="POST"){
    const b=await body(),listName=cleanText(b.name,80),rows=Array.isArray(b.rows)?b.rows:null;
    if(!listName||!/[a-z0-9]/i.test(listName))return json({error:"Enter a valid list name."},400);
    if(!rows||rows.length<1||rows.length>500)return json({error:"Upload between 1 and 500 contacts per CSV file."},400);
    const seen=new Set(),valid=[],counts={duplicates:0,noConsent:0,invalid:0};
    for(const row of rows){
      if(!row||typeof row!=="object"||Array.isArray(row)){counts.invalid++;continue;}
      const email=cleanText(row.email,254)?.toLowerCase(),name=cleanText(row.name,120)||null;
      if(!email||!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)){counts.invalid++;continue;}
      if(!(row.email_consent===true||row.email_consent===1)){counts.noConsent++;continue;}
      const suppressed=await db.prepare("SELECT email FROM email_unsubscribes WHERE email=? COLLATE NOCASE").bind(email).first();
      if(suppressed){counts.unsubscribed=(counts.unsubscribed||0)+1;continue;}
      if(seen.has(email)){counts.duplicates++;continue;}seen.add(email);
      valid.push({email,name});
    }
    const existingList=await db.prepare("SELECT id FROM email_lists WHERE name=? COLLATE NOCASE").bind(listName).first();
    let duplicates=counts.duplicates;
    if(existingList&&valid.length){
      const existingEmails=new Set();
      for(let i=0;i<valid.length;i+=80){
        const chunk=valid.slice(i,i+80),placeholders=chunk.map(()=>"?").join(",");
        const found=await db.prepare("SELECT email FROM email_list_contacts WHERE list_id=? AND email IN ("+placeholders+")").bind(existingList.id,...chunk.map(row=>row.email)).all();
        for(const item of found.results||[])existingEmails.add(String(item.email||"").toLowerCase());
      }
      for(const row of valid){if(existingEmails.has(row.email)){duplicates++;row.skip=true;}}
    }
    const accepted=valid.filter(x=>!x.skip);
    const currentCount=existingList?Number((await db.prepare("SELECT COUNT(*) AS total FROM email_list_contacts WHERE list_id=?").bind(existingList.id).first())?.total||0):0;
    if(b.preview===true)return json({valid:accepted.length,duplicates,noConsent:counts.noConsent,unsubscribed:counts.unsubscribed||0,invalid:counts.invalid,existingList:!!existingList,existingCount:currentCount,preview:accepted.slice(0,10)});
    if(currentCount+accepted.length>1000)return json({error:"Each CRM email list supports up to 1,000 consented contacts. Create a separate list for additional contacts."},400);
    if(b.commit!==true)return json({error:"Confirm the import before saving contacts."},400);
    if(!accepted.length)return json({imported:0,duplicates,noConsent:counts.noConsent,unsubscribed:counts.unsubscribed||0,invalid:counts.invalid});
    await db.prepare("INSERT OR IGNORE INTO email_lists(name) VALUES(?)").bind(listName).run();
    const list=await db.prepare("SELECT id FROM email_lists WHERE name=? COLLATE NOCASE").bind(listName).first();
    let imported=0;
    for(let i=0;i<accepted.length;i+=50){
      const chunk=accepted.slice(i,i+50);
      const statements=chunk.map(row=>db.prepare("INSERT OR IGNORE INTO email_list_contacts(list_id,email,name,consent_source) VALUES(?,?,?,'CSV import with explicit consent')").bind(list.id,row.email,row.name));
      const results=await db.batch(statements);
      imported+=(results||[]).reduce((total,result)=>total+Number(result&&result.meta&&result.meta.changes||0),0);
    }
    duplicates+=accepted.length-imported;
    return json({ok:true,imported,duplicates,noConsent:counts.noConsent,unsubscribed:counts.unsubscribed||0,invalid:counts.invalid,list_id:list.id},201);
  }
  const emailListSyncMatch=path.match(/^\/admin\/stats\/api\/email-lists\/(\d+)\/sync$/);
  if(emailListSyncMatch&&method==="POST"){
    const listId=Number(emailListSyncMatch[1]),b=await body();
    if(!Number.isSafeInteger(listId)||listId<1)return json({error:"Invalid email list."},400);
    if(b.confirm_sync!==true)return json({error:"Explicit contact-sync confirmation is required."},400);
    const list=await db.prepare("SELECT id,name,brevo_list_id FROM email_lists WHERE id=?").bind(listId).first();
    if(!list)return json({error:"Email list not found."},404);
    const rows=await db.prepare("SELECT email,name FROM email_list_contacts WHERE list_id=? ORDER BY id LIMIT 1000").bind(listId).all();
    const allContacts=rows.results||[],totalContacts=allContacts.length;
    if(!totalContacts)return json({error:"This list has no consented contacts to sync."},400);
    const offset=Math.max(0,Math.min(totalContacts,Math.floor(Number(b.offset)||0)));
    const limit=Math.max(1,Math.min(5,Math.floor(Number(b.limit)||5)));
    const contacts=allContacts.slice(offset,offset+limit);
    const result=await syncCrmEmailList(env,db,list,contacts);
    if(result.error)return json({error:result.error},result.status||502);
    const nextOffset=offset+contacts.length;
    return json({ok:result.failed===0,...result,offset,next_offset:nextOffset,total_contacts:totalContacts,done:nextOffset>=totalContacts});
  }
  const emailListSendMatch=path.match(/^\/admin\/stats\/api\/email-lists\/(\d+)\/send$/);
  if(emailListSendMatch&&method==="POST"){
    return json({error:"Direct bulk sending is disabled. Use the resumable CRM campaign queue; no emails were sent."},409);
  }
  if(path==="/admin/stats/api/brevo/overview"&&method==="GET"){
    const endpoints=[
      ["account","account"],
      ["senders","senders?limit=50&offset=0"],
      ["domains","senders/domains"],
      ["folders","contacts/folders?limit=50&offset=0"],
      ["lists","contacts/lists?limit=50&offset=0"],
      ["contacts","contacts?limit=1&offset=0"],
      ["templates","smtp/templates?limit=50&offset=0"],
      ["transactional","smtp/statistics/aggregatedReport?days=30"],
      ["blockedContacts","smtp/blockedContacts?limit=1&offset=0"],
      ["blockedDomains","smtp/blockedDomains"]
    ];
    const results=await Promise.all(endpoints.map(async([key,endpoint])=>[key,await brevoApiRequest(env,endpoint)]));
    const data=Object.fromEntries(results),account=data.account.payload||{};
    if(data.account.error)return json({connected:false,error:data.account.error,available:Object.fromEntries(results.map(([key,result])=>[key,!result.error]))},data.account.status||503);
    const lists=data.lists.payload?.lists||[],templates=data.templates.payload?.templates||[];
    const domains=data.domains.payload?.domains||[],senders=data.senders.payload?.senders||[];
    const folders=data.folders.payload?.folders||[];
    const stats=data.transactional.payload||{};
    const plans=Array.isArray(account.plan)?account.plan.map(item=>({type:cleanText(item.type,40),credits:Number(item.credits||0),creditsType:cleanText(item.creditsType,40),nextRenewal:item.nextRenewal||null})): [];
    const errors=Object.entries(data).filter(([,result])=>result.error).map(([key])=>key);
    return json({
      connected:true,
      syncedAt:new Date().toISOString(),
      account:{companyName:cleanText(account.companyName,120),email:cleanText(account.email,254),firstName:cleanText(account.firstName,80),lastName:cleanText(account.lastName,80),enterprise:!!account.enterprise,organizationId:cleanText(account.organization_id,80),userId:account.user_id||null,plan:plans,planVerticals:Array.isArray(account.planVerticals)?account.planVerticals.map(item=>({name:cleanText(item.name||item.type,60),credits:Number(item.credits||0),creditsType:cleanText(item.creditsType,40),type:cleanText(item.type,40)})):[],marketingAutomationEnabled:!!(account.marketingAutomation&&account.marketingAutomation.enabled)},
      senders:senders.map(item=>({id:Number(item.id||0),name:cleanText(item.name,120),email:cleanText(item.email,254),active:!!item.active,ips:Array.isArray(item.ips)?item.ips.slice(0,10):[]})),
      domains:domains.map(item=>({id:cleanText(item.id,80),domain:cleanText(item.domain_name,253),verified:!!item.verified,authenticated:!!item.authenticated,provider:cleanText(item.provider,80)})),
      folders:folders.map(item=>({id:Number(item.id||0),name:cleanText(item.name,120),totalLists:Number(item.totalLists||item.total_lists||0)})),
      lists:lists.map(item=>({id:Number(item.id||0),name:cleanText(item.name,120),folderId:Number(item.folderId||0),totalSubscribers:Number(item.totalSubscribers||0),totalBlacklisted:Number(item.totalBlacklisted||0),uniqueSubscribers:Number(item.uniqueSubscribers||0),dynamicList:!!item.dynamicList,createdAt:item.createdAt||null})),
      contacts:{total:Number(data.contacts.payload?.count||0),listsBlacklistedTotal:lists.reduce((sum,item)=>sum+Number(item.totalBlacklisted||0),0)},
      templates:{count:Number(data.templates.payload?.count||templates.length),items:templates.map(item=>({id:Number(item.id||0),name:cleanText(item.name,160),subject:cleanText(item.subject,180),isActive:!!item.isActive,senderEmail:cleanText(item.sender&&item.sender.email,254),createdAt:item.createdAt||null,modifiedAt:item.modifiedAt||null}))},
      transactional:{period:cleanText(stats.range,80)||"Last 30 days",requests:Number(stats.requests||0),delivered:Number(stats.delivered||0),opens:Number(stats.opens||0),uniqueOpens:Number(stats.uniqueOpens||0),clicks:Number(stats.clicks||0),uniqueClicks:Number(stats.uniqueClicks||0),hardBounces:Number(stats.hardBounces||0),softBounces:Number(stats.softBounces||0),blocked:Number(stats.blocked||0),invalid:Number(stats.invalid||0),spamReports:Number(stats.spamReports||0),unsubscribed:Number(stats.unsubscribed||0)},
      blocked:{transactionalContacts:Number(data.blockedContacts.payload?.count||0),domains:Array.isArray(data.blockedDomains.payload?.domains)?data.blockedDomains.payload.domains.map(item=>cleanText(item.domain||item,253)).filter(Boolean):[]},
      available:Object.fromEntries(results.map(([key,result])=>[key,!result.error])),
      partialErrors:errors
    });
  }
  if(path==="/admin/stats/api/email-campaigns"&&method==="GET"){
    const result=await brevoCampaignRequest(env,"emailCampaigns?type=classic&limit=50&offset=0&sort=desc&statistics=globalStats");
    if(result.error)return json({error:result.error},result.status);
    const campaigns=Array.isArray(result.payload.campaigns)?result.payload.campaigns:[];
    return json({campaigns:campaigns.map(c=>({
      id:c.id,name:c.name,subject:c.subject,status:c.status,createdAt:c.createdAt,
      scheduledAt:c.scheduledAt,modifiedAt:c.modifiedAt,
      statistics:c.statistics?{globalStats:c.statistics.globalStats||{}}:{globalStats:{}}
    })),count:Number(result.payload.count||campaigns.length),syncedAt:new Date().toISOString()});
  }
  const campaignMatch=path.match(/^\/admin\/stats\/api\/email-campaigns\/(\d+)$/);
  if(campaignMatch&&method==="GET"){
    const campaignId=Number(campaignMatch[1]);
    if(!Number.isSafeInteger(campaignId)||campaignId<1)return json({error:"Invalid campaign ID."},400);
    const result=await brevoCampaignRequest(env,"emailCampaigns/"+campaignId+"?statistics=globalStats");
    if(result.error)return json({error:result.error},result.status);
    const c=result.payload||{};
    return json({campaign:{
      id:c.id,name:c.name,subject:c.subject,status:c.status,createdAt:c.createdAt,
      scheduledAt:c.scheduledAt,modifiedAt:c.modifiedAt,sender:c.sender||null,
      replyTo:c.replyTo||null,recipients:c.recipients||{},
      statistics:c.statistics?{globalStats:c.statistics.globalStats||{}}:{globalStats:{}}
    }});
  }
  const emailLogMatch=path.match(/^\/admin\/stats\/api\/email-logs\/(\d+)$/);
  if(emailLogMatch&&method==="DELETE"){
    const logId=Number(emailLogMatch[1]);
    const existing=await db.prepare("SELECT id,message_id FROM email_logs WHERE id=?").bind(logId).first();
    if(!existing)return json({error:"Sent email record not found."},404);
    if(existing.message_id){
      await db.batch([
        db.prepare("DELETE FROM email_messages WHERE message_id=?").bind(existing.message_id),
        db.prepare("DELETE FROM email_logs WHERE id=?").bind(logId)
      ]);
    }else{
      await db.prepare("DELETE FROM email_logs WHERE id=?").bind(logId).run();
    }
    return json({ok:true,deleted:true});
  }
  const emailMatch=path.match(/^\/admin\/stats\/api\/emails\/(\d+)(?:\/(read|reply|delete|thread|folder))?$/);
  if(path==="/admin/stats/api/emails"&&method==="GET"){
    const [sent,messages,unread]=await Promise.all([
      db.prepare("SELECT id,recipient_email,recipient_name,subject,message_id,status,sent_at FROM email_logs ORDER BY id DESC LIMIT 100").all(),
      db.prepare("SELECT id,direction,sender_email,recipient_email,subject,substr(body_text,1,220) AS preview,status,is_read,received_at,sent_at,thread_id,mailbox_folder FROM email_messages ORDER BY COALESCE(received_at,sent_at) DESC,id DESC LIMIT 250").all(),
      db.prepare("SELECT COUNT(*) AS total FROM email_messages WHERE direction='inbound' AND mailbox_folder='inbox' AND is_read=0").first()
    ]);
    return json({emails:sent.results||[],messages:messages.results||[],unread:unread&&unread.total||0});
  }
  if(emailMatch){
    const id=Number(emailMatch[1]),action=emailMatch[2]||"";

    if(action==="folder"&&method==="PATCH"){
      const b=await body(),folder=cleanText(b.folder,20);
      if(!["inbox","sent","spam","trash","archived"].includes(folder))return json({error:"Choose a valid destination folder."},400);
      const existing=await db.prepare("SELECT id,direction FROM email_messages WHERE id=?").bind(id).first();
      if(!existing)return json({error:"Email not found."},404);
      if(folder==="inbox"&&existing.direction==="outbound")return json({error:"Sent messages cannot be moved into the inbox."},400);
      if(folder==="sent"&&existing.direction!=="outbound")return json({error:"Only sent messages can be moved to Sent."},400);
      await db.prepare("UPDATE email_messages SET mailbox_folder=? WHERE id=?").bind(folder,id).run();
      return json({ok:true,folder});
    }
    if(action==="thread"&&method==="GET"){
      const selected=await db.prepare("SELECT id,thread_id,message_id FROM email_messages WHERE id=?").bind(id).first();
      if(!selected)return json({error:"Email not found."},404);
      const threadId=selected.thread_id||selected.message_id||String(selected.id);
      const result=await db.prepare("SELECT id,direction,sender_email,recipient_email,subject,body_text,message_id,in_reply_to,status,is_read,received_at,sent_at,thread_id FROM email_messages WHERE thread_id=? OR id=? ORDER BY COALESCE(received_at,sent_at),id").bind(threadId,id).all();
      return json({messages:result.results||[],thread_id:threadId});
    }
    if(action==="read"&&method==="POST"){const r=await db.prepare("UPDATE email_messages SET is_read=1 WHERE id=? AND direction='inbound'").bind(id).run();if(!r.meta||r.meta.changes!==1)return json({error:"Incoming email not found."},404);return json({ok:true});}
    if(action==="delete"&&method==="DELETE"){
      const existing=await db.prepare("SELECT id,direction,message_id,mailbox_folder FROM email_messages WHERE id=?").bind(id).first();
      if(!existing)return json({error:"Email not found."},404);
      if(existing.mailbox_folder!=="trash")return json({error:"Move this message to Trash before permanently deleting it."},409);
      if(existing.direction==="outbound"&&existing.message_id){
        await db.batch([
          db.prepare("DELETE FROM email_logs WHERE message_id=?").bind(existing.message_id),
          db.prepare("DELETE FROM email_messages WHERE id=?").bind(id)
        ]);
      }else{
        await db.prepare("DELETE FROM email_messages WHERE id=?").bind(id).run();
      }
      return json({ok:true,deleted:true});
    }
    if(action==="reply"&&method==="POST"){
      const b=await body(),message=String(b.message||"").replace(/\r\n?/g,"\n").trim();
      if(!message||message.length>5000)return json({error:"Reply must contain 1–5,000 characters."},400);
      const parent=await db.prepare("SELECT * FROM email_messages WHERE id=? AND direction='inbound'").bind(id).first();
      if(!parent)return json({error:"Incoming email not found."},404);
      if(!parent.sender_email||!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(parent.sender_email))return json({error:"Sender address is invalid."},400);
      const sent=await sendCrmEmail(env,db,{recipient:parent.sender_email,subject:/^re:/i.test(parent.subject)?parent.subject:"Re: "+parent.subject,message,parent});
      if(sent.error)return json({error:sent.error,detail:sent.detail},sent.status);
      return json({ok:true,message_id:sent.message_id,history_saved:sent.history_saved,warning:sent.warning},201);
    }
    if(!action&&method==="GET"){
      const email=await db.prepare("SELECT * FROM email_messages WHERE id=?").bind(id).first();
      if(!email)return json({error:"Email not found."},404);
      if(email.direction==="inbound")await db.prepare("UPDATE email_messages SET is_read=1 WHERE id=?").bind(id).run();
      return json({email});
    }
  }
  if(path==="/admin/stats/api/emails"&&method==="POST"){
    const b=await body(),recipient=cleanText(b.recipient_email,254)?.toLowerCase(),recipientName=cleanText(b.recipient_name,120),subject=cleanText(b.subject,180),message=b.message==null?"":String(b.message).replace(/\r\n?/g,"\n").trim();
    if(b.confirm_individual!==true)return json({error:"Confirm this is an appropriate individual business email."},400);
    if(!recipient||recipient.length>254||!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(recipient))return json({error:"Enter one valid recipient email address."},400);
    if(!subject||/[\r\n]/.test(subject))return json({error:"A valid email subject is required."},400);
    if(!message||message.length>5000)return json({error:"Message must contain 1–5,000 characters."},400);
    const sent=await sendCrmEmail(env,db,{recipient,recipientName,subject,message,parent:null});
    if(sent.error)return json({error:sent.error,detail:sent.detail},sent.status);
    return json({ok:true,message_id:sent.message_id,history_saved:sent.history_saved,warning:sent.warning},201);
  }
  if(path==="/admin/stats/api/leads/import"&&method==="POST"){
    const b=await body(),rows=Array.isArray(b.rows)?b.rows:null;
    if(!rows||rows.length<1||rows.length>100)return json({error:"Upload between 1 and 100 contact rows at a time."},400);
    const normalized=[],seen=new Set();let invalid=0,duplicates=0;
    for(const row of rows){
      if(!row||typeof row!=="object"||Array.isArray(row)){invalid++;continue;}
      const name=cleanText(row.name,120),email=cleanText(row.email,180)?.toLowerCase()||null;
      if(!name||(email&&!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email))){invalid++;continue;}
      const phone=cleanText(row.phone,50),company=cleanText(row.company,120),source=cleanText(row.source,80)||"Imported CSV";
      const status=CRM_STATUSES.has(row.status)?row.status:"new",priority=CRM_PRIORITIES.has(row.priority)?row.priority:"normal";
      const notes=cleanText(row.notes,4000),consent=row.email_consent===true||row.email_consent===1?1:0;
      if(email){
        if(seen.has(email)){duplicates++;continue;}
        seen.add(email);
        const existing=await db.prepare("SELECT id FROM leads WHERE lower(trim(email))=? LIMIT 1").bind(email).first();
        if(existing){duplicates++;continue;}
      }
      normalized.push({name,email,phone,company,source,status,priority,notes,consent});
    }
    if(b.preview===true)return json({valid:normalized.length,duplicates,invalid,preview:normalized.slice(0,10).map(({name,email,phone,source})=>({name,email,phone,source}))});
    if(b.commit!==true)return json({error:"Confirm the import before saving contacts."},400);
    if(!normalized.length)return json({imported:0,duplicates,invalid});
    const statements=normalized.map(row=>db.prepare("INSERT INTO leads(name,email,phone,source,status,notes,company,priority,follow_up_at,email_consent,updated_at) VALUES(?,?,?,?,?,?,?,?,NULL,?,CURRENT_TIMESTAMP)").bind(row.name,row.email,row.phone,row.source,row.status,row.notes,row.company,row.priority,row.consent));
    await db.batch(statements);
    return json({ok:true,imported:normalized.length,duplicates,invalid},201);
  }
  if(path==="/admin/stats/api/leads"&&method==="GET"){
    const status=cleanText(url.searchParams.get("status"),30),search=cleanText(url.searchParams.get("q"),100),archive=cleanText(url.searchParams.get("archived"),10)||"active",clauses=[],params=[];
    if(!["active","archived","all"].includes(archive))return json({error:"Invalid archive filter."},400);
    if(archive==="active")clauses.push("l.archived_at IS NULL");
    else if(archive==="archived")clauses.push("l.archived_at IS NOT NULL");
    if(status&&status!=="all"){clauses.push("l.status = ?");params.push(status);}
    if(search){clauses.push("(l.name LIKE ? OR l.email LIKE ? OR l.phone LIKE ? OR l.company LIKE ?)");params.push("%"+search+"%","%"+search+"%","%"+search+"%","%"+search+"%");}
    const offset=Math.max(0,Math.min(100000,Number.parseInt(url.searchParams.get("offset")||"0",10)||0));
    const where=clauses.length?"WHERE "+clauses.join(" AND "):"";
    const [result,summary]=await Promise.all([
      db.prepare("SELECT l.id,l.name,l.email,l.phone,l.source,l.status,l.notes,l.created_at,l.updated_at,l.company,l.priority,l.follow_up_at,l.email_consent,l.archived_at,l.deal_value_cents,l.won_at,(SELECT COUNT(*) FROM tasks t WHERE t.lead_id=l.id AND t.status='open') AS open_tasks FROM leads l "+where+" ORDER BY CASE l.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END,COALESCE(l.follow_up_at,'9999-12-31'),l.updated_at DESC,l.id DESC LIMIT 201 OFFSET ?").bind(...params,offset).all(),
      db.prepare("SELECT (SELECT COUNT(*) FROM leads WHERE archived_at IS NULL) AS total,(SELECT COUNT(*) FROM leads WHERE archived_at IS NULL AND follow_up_at IS NOT NULL AND status NOT IN ('won','lost')) AS scheduled_followups,(SELECT COUNT(*) FROM tasks WHERE status='open' AND due_at IS NOT NULL AND datetime(due_at) < CURRENT_TIMESTAMP) AS overdue_tasks,(SELECT COUNT(*) FROM leads WHERE archived_at IS NULL AND status='won') AS won,(SELECT COUNT(*) FROM leads WHERE archived_at IS NOT NULL) AS archived,(SELECT COALESCE(SUM(deal_value_cents),0) FROM leads WHERE archived_at IS NULL AND status NOT IN ('won','lost')) AS pipeline_value_cents,(SELECT COALESCE(SUM(deal_value_cents),0) FROM leads WHERE archived_at IS NULL AND status='won') AS won_value_cents").first()
    ]);
    const found=result.results||[],hasMore=found.length>200;
    return json({leads:found.slice(0,200),summary,has_more:hasMore,next_offset:hasMore?offset+200:null});
  }
  if(path==="/admin/stats/api/leads"&&method==="POST"){
    const b=await body(),name=cleanText(b.name,120),status=CRM_STATUSES.has(b.status)?b.status:"new",priority=CRM_PRIORITIES.has(b.priority)?b.priority:"normal",follow=validDate(b.follow_up_at),dealValue=moneyCents(b.deal_value);
    if(!name)return json({error:"A lead name is required."},400);
    if(follow===undefined)return json({error:"Follow-up date is invalid."},400);
    if(dealValue===undefined)return json({error:"Deal value must be a non-negative amount up to $100,000,000."},400);
    const result=await db.prepare("INSERT INTO leads(name,email,phone,source,status,notes,company,priority,follow_up_at,email_consent,deal_value_cents,won_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)").bind(name,cleanText(b.email,180),cleanText(b.phone,50),cleanText(b.source,80),status,cleanText(b.notes,4000),cleanText(b.company,120),priority,follow,b.email_consent===true?1:0,dealValue,status==="won"?new Date().toISOString():null).run();
    const leadId=result.meta?.last_row_id;
    await db.prepare("INSERT INTO lead_activity(lead_id,activity_type,details) VALUES(?,?,?)").bind(leadId,"created","Lead created").run();
    return json({lead:await db.prepare("SELECT * FROM leads WHERE id=?").bind(leadId).first()},201);
  }
  if(idMatch){
    const leadId=Number(idMatch[1]);
    if(method==="DELETE"&&!idMatch[2]){
      const existing=await db.prepare("SELECT id,archived_at FROM leads WHERE id=?").bind(leadId).first();
      if(!existing)return json({error:"Lead not found."},404);
      if(existing.archived_at)return json({ok:true,archived:true,already_archived:true});
      await db.batch([
        db.prepare("UPDATE leads SET archived_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND archived_at IS NULL").bind(leadId),
        db.prepare("INSERT INTO lead_activity(lead_id,activity_type,details) VALUES(?,'archived','Lead archived; related tasks and activity retained')").bind(leadId)
      ]);
      return json({ok:true,archived:true});
    }
    if(idMatch[2]==="restore"&&method==="POST"){
      const existing=await db.prepare("SELECT id,archived_at FROM leads WHERE id=?").bind(leadId).first();
      if(!existing)return json({error:"Lead not found."},404);
      if(!existing.archived_at)return json({ok:true,restored:true,already_active:true});
      await db.batch([
        db.prepare("UPDATE leads SET archived_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND archived_at IS NOT NULL").bind(leadId),
        db.prepare("INSERT INTO lead_activity(lead_id,activity_type,details) VALUES(?,'restored','Lead restored from archive')").bind(leadId)
      ]);
      return json({ok:true,restored:true});
    }
    if(idMatch[2]==="activity"&&method==="GET"){
      const [activities,tasks]=await Promise.all([
        db.prepare("SELECT id,activity_type,details,created_at FROM lead_activity WHERE lead_id=? ORDER BY created_at DESC,id DESC LIMIT 100").bind(leadId).all(),
        db.prepare("SELECT id,title,due_at,status,created_at,completed_at FROM tasks WHERE lead_id=? ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END,COALESCE(due_at,'9999-12-31') LIMIT 100").bind(leadId).all()
      ]);
      return json({activities:activities.results||[],tasks:tasks.results||[]});
    }
    if(idMatch[2]==="activity"&&method==="POST"){
      const b=await body(),details=cleanText(b.details,2000);
      if(!details)return json({error:"Activity note cannot be empty."},400);
      if(!await db.prepare("SELECT id FROM leads WHERE id=?").bind(leadId).first())return json({error:"Lead not found."},404);
      await db.prepare("INSERT INTO lead_activity(lead_id,activity_type,details) VALUES(?,?,?)").bind(leadId,"note",details).run();
      return json({ok:true});
    }
    if(method==="PATCH"){
      const b=await body(),fields={name:"name",email:"email",phone:"phone",source:"source",status:"status",notes:"notes",company:"company",priority:"priority",follow_up_at:"follow_up_at",email_consent:"email_consent",deal_value:"deal_value_cents"},updates=[],values=[];
      for(const [key,column] of Object.entries(fields)){
        if(!(key in b))continue;
        let value=b[key];
        if(key==="name"){value=cleanText(value,120);if(!value)return json({error:"Lead name cannot be empty."},400);}
        else if(key==="status"){if(!CRM_STATUSES.has(value))return json({error:"Invalid lead status."},400);}
        else if(key==="priority"){if(!CRM_PRIORITIES.has(value))return json({error:"Invalid priority."},400);}
        else if(key==="follow_up_at"){value=validDate(value);if(value===undefined)return json({error:"Follow-up date is invalid."},400);}
        else if(key==="email_consent")value=value===true||value===1?1:0;
        else if(key==="deal_value"){value=moneyCents(value);if(value===undefined)return json({error:"Deal value must be a non-negative amount up to $100,000,000."},400);}
        else value=cleanText(value,key==="notes"?4000:key==="email"?180:key==="phone"?50:120);
        updates.push(column+"=?");values.push(value);
      }
      if(!updates.length)return json({error:"No supported fields supplied."},400);
      const previous=await db.prepare("SELECT id,status,won_at FROM leads WHERE id=?").bind(leadId).first();
      if(!previous)return json({error:"Lead not found."},404);
      if(b.status&&b.status!==previous.status){updates.push("won_at=?");values.push(b.status==="won"?(previous.won_at||new Date().toISOString()):null);}
      updates.push("updated_at=CURRENT_TIMESTAMP");
      await db.prepare("UPDATE leads SET "+updates.join(",")+" WHERE id=?").bind(...values,leadId).run();
      if(b.status&&b.status!==previous.status)await db.prepare("INSERT INTO lead_activity(lead_id,activity_type,details) VALUES(?,?,?)").bind(leadId,"status_change","Status changed from "+previous.status+" to "+b.status).run();
      return json({lead:await db.prepare("SELECT * FROM leads WHERE id=?").bind(leadId).first()});
    }
    if(method==="GET"){const lead=await db.prepare("SELECT * FROM leads WHERE id=?").bind(leadId).first();return lead?json({lead}):json({error:"Lead not found."},404);}
  }
  if(path==="/admin/stats/api/tasks"&&method==="POST"){
    const b=await body(),title=cleanText(b.title,160),due=validDate(b.due_at);
    if(!title)return json({error:"Task title is required."},400);
    if(due===undefined)return json({error:"Task due date is invalid."},400);
    const leadId=b.lead_id==null||b.lead_id===""?null:Number(b.lead_id);
    if(leadId!==null&&(!Number.isInteger(leadId)||leadId<1))return json({error:"Invalid lead reference."},400);
    if(leadId!==null&&!await db.prepare("SELECT id FROM leads WHERE id=?").bind(leadId).first())return json({error:"Lead not found."},404);
    const result=await db.prepare("INSERT INTO tasks(lead_id,title,due_at,status) VALUES(?,?,?,'open')").bind(leadId,title,due).run();
    if(leadId!==null)await db.prepare("INSERT INTO lead_activity(lead_id,activity_type,details) VALUES(?,?,?)").bind(leadId,"task_created",title).run();
    return json({task:await db.prepare("SELECT * FROM tasks WHERE id=?").bind(result.meta?.last_row_id).first()},201);
  }
  if(taskMatch&&method==="PATCH"){
    const taskId=Number(taskMatch[1]),b=await body();
    if(!["open","completed","cancelled"].includes(b.status))return json({error:"Invalid task status."},400);
    const task=await db.prepare("SELECT id,lead_id FROM tasks WHERE id=?").bind(taskId).first();
    if(!task)return json({error:"Task not found."},404);
    await db.prepare("UPDATE tasks SET status=?,completed_at=CASE WHEN ?='completed' THEN CURRENT_TIMESTAMP ELSE NULL END WHERE id=?").bind(b.status,b.status,taskId).run();
    if(task.lead_id!==null)await db.prepare("INSERT INTO lead_activity(lead_id,activity_type,details) VALUES(?,?,?)").bind(task.lead_id,"task_"+b.status,"Task "+b.status).run();
    return json({ok:true});
  }
  return json({error:"Not found."},404);
}

