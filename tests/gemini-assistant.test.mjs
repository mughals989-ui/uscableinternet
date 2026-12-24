import test from "node:test";
import assert from "node:assert/strict";
import { geminiAssistantRoute } from "../cloudflare/uscableinternet-stats-api/modules/ai-assistant.mjs";

function mockDb() {
  let pending=null;
  return {
    prepare(sql) {
      let values=[];
      return {
        bind(...args){values=args;return this;},
        async first(){
          if(sql.startsWith("UPDATE crm_ai_pending_actions")) {
            if(!pending)return null;
            const row={action_json:pending};
            pending=null;
            return row;
          }
          return {};
        },
        async all(){return {results:[]};},
        async run(){
          if(sql.startsWith("INSERT INTO crm_ai_pending_actions"))pending=values[1];
          return {success:true,meta:{changes:1}};
        }
      };
    }
  };
}
function request(body) {
  return new Request("https://example.test/admin/stats/api/ai/assistant",{
    method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)
  });
}
function geminiPlan(plan) {
  return async (url,options)=>{
    assert.equal(url,"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent");
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(plan)}]}}]});
  };
}

test("Gemini assistant rejects oversized bodies even without Content-Length", async()=>{
  const response=await geminiAssistantRoute(request({message:"x".repeat(12001)}),{GEMINI_API_KEY:"test-key"});
  assert.equal(response.status,413);
});

test("Gemini assistant sanitizes control characters and returns structured answers",async()=>{
  const original=globalThis.fetch;
  let sent;
  globalThis.fetch=async(url,options)=>{
    sent=JSON.parse(options.body);
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({kind:"answer",answer:"CRM summary received."})}]}}]});
  };
  try{
    const response=await geminiAssistantRoute(request({message:"hello\u0001world"}),{GEMINI_API_KEY:"test-key",DB:mockDb()},async()=>Response.json({}));
    const data=await response.json();
    assert.equal(response.status,200);
    assert.match(sent.contents.at(-1).parts[0].text,/Administrator command: hello world$/);
    assert.equal(data.answer,"CRM summary received.");
  }finally{globalThis.fetch=original;}
});

test("safe lead creation is executed only through the CRM route handler",async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=geminiPlan({kind:"action",answer:"I will create the lead.",operation:"create_lead",args:{name:"Test Contact",email:"test@example.com"}});
  let called=false;
  try{
    const response=await geminiAssistantRoute(request({message:"Create a lead named Test Contact"}),{GEMINI_API_KEY:"test-key",DB:mockDb()},async(req,env,url)=>{
      called=true;
      assert.equal(req.method,"POST");
      assert.equal(url.pathname,"/admin/stats/api/leads");
      const body=await req.json();
      assert.equal(body.name,"Test Contact");
      return Response.json({lead:{id:42,name:body.name}},{status:201});
    });
    const data=await response.json();
    assert.equal(response.status,200,JSON.stringify(data));
    assert.equal(called,true);
    assert.equal(data.result.lead.id,42);
  }finally{globalThis.fetch=original;}
});

test("email sending requires a one-time confirmation before calling CRM",async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=geminiPlan({kind:"action",answer:"Review this email before sending.",operation:"send_email",args:{recipient_email:"customer@example.com",subject:"Your internet options",message:"Hello there"}});
  const db=mockDb();
  let sent=false;
  const crm=async(req,env,url)=>{sent=true;assert.equal(url.pathname,"/admin/stats/api/emails");return Response.json({ok:true,message_id:"sent-1"},{status:201});};
  try{
    const proposed=await geminiAssistantRoute(request({message:"Send this email"}),{GEMINI_API_KEY:"test-key",DB:db},crm);
    const proposal=await proposed.json();
    assert.equal(proposal.requires_confirmation,true);
    assert.ok(proposal.confirm_id);
    assert.equal(sent,false);
    const confirmed=await geminiAssistantRoute(request({confirm_id:proposal.confirm_id}),{GEMINI_API_KEY:"test-key",DB:db},crm);
    const confirmedData=await confirmed.json();
    assert.equal(confirmed.status,200,JSON.stringify(confirmedData));
    assert.equal(sent,true);
    const replay=await geminiAssistantRoute(request({confirm_id:proposal.confirm_id}),{GEMINI_API_KEY:"test-key",DB:db},crm);
    assert.equal(replay.status,409);
  }finally{globalThis.fetch=original;}
});

test("unsupported CRM operations are rejected instead of executed",async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=geminiPlan({kind:"action",answer:"",operation:"run_sql",args:{query:"DROP TABLE leads"}});
  let called=false;
  try{
    const response=await geminiAssistantRoute(request({message:"Run SQL"}),{GEMINI_API_KEY:"test-key",DB:mockDb()},async()=>{called=true;return Response.json({});});
    assert.equal(response.status,200);
    assert.equal(called,false);
    assert.match((await response.json()).error,/not enabled/);
  }finally{globalThis.fetch=original;}
});
