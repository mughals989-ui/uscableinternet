import { json, cleanText } from "./shared.mjs";
import { processCampaignBatch, campaignSendingEnabled, recoverExpiredCampaignLease } from "./campaign-processor.mjs";
import { brevoApiRequest } from "./brevo.mjs";

const BASE = "/admin/stats/api/campaign-queue";
const emailPattern = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

async function readBody(request) {
  if (Number(request.headers.get("content-length") || 0) > 20000) throw new Error("Request too large.");
  try { return await request.json(); } catch { throw new Error("Invalid JSON body."); }
}

export async function campaignQueueRoute(request, env, url) {
  const path = url.pathname, method = request.method, db = env.DB;
  if (path === BASE && method === "GET") {
    const result = await db.prepare(
      "SELECT j.id,j.list_id,j.campaign_name,j.subject,j.status,j.provider_campaign_id,j.total_recipients,j.sent_count,j.failed_count,j.suppressed_count,j.created_at,j.updated_at,j.last_error,j.lease_expires_at,j.send_attempted_at,(SELECT COUNT(*) FROM crm_campaign_recipients r WHERE r.campaign_job_id=j.id AND r.status='pending') AS pending_count,(SELECT COUNT(*) FROM crm_campaign_recipients r WHERE r.campaign_job_id=j.id AND r.status='uncertain') AS uncertain_count,(SELECT COUNT(*) FROM crm_campaign_recipients r WHERE r.campaign_job_id=j.id AND r.status='sending') AS sending_count,(SELECT COUNT(*) FROM crm_campaign_recipients r WHERE r.campaign_job_id=j.id AND r.status='sending' AND r.provider_synced_at IS NOT NULL) AS prepared_count FROM crm_campaign_jobs j ORDER BY j.id DESC LIMIT 50"
    ).all();
    return json({ jobs: result.results || [], sending_enabled: campaignSendingEnabled(env) });
  }
  if (path === BASE && method === "POST") {
    const b = await readBody(request);
    const listId = Number(b.list_id);
    const campaignName = cleanText(b.campaign_name, 100);
    const subject = cleanText(b.subject, 180);
    const message = typeof b.message === "string" ? b.message.replace(/\r\n?/g, "\n").trim() : "";
    if (b.confirm_draft !== true) return json({ error: "Confirm saving this campaign draft." }, 400);
    if (!Number.isSafeInteger(listId) || listId < 1) return json({ error: "Choose a valid CRM email list." }, 400);
    if (!campaignName || !subject || /[\r\n]/.test(subject)) return json({ error: "Campaign name and a valid subject are required." }, 400);
    if (!message || message.length > 12000) return json({ error: "Email message must contain 1–12,000 characters." }, 400);
    let buttonUrl = cleanText(b.button_url, 1000);
    if (buttonUrl) {
      try { const parsed = new URL(buttonUrl); if (parsed.protocol !== "https:") throw new Error(); buttonUrl = parsed.toString(); }
      catch { return json({ error: "The button link must be a valid HTTPS URL." }, 400); }
    }
    const list = await db.prepare("SELECT id,name FROM email_lists WHERE id=?").bind(listId).first();
    if (!list) return json({ error: "CRM email list not found." }, 404);
    const configuredLimit = Number(env.BREVO_DAILY_CAMPAIGN_LIMIT || 300);
    const dailyLimit = Number.isInteger(configuredLimit) && configuredLimit > 0 ? Math.min(configuredLimit, 1000) : 300;
    const contactsResult = await db.prepare("SELECT email,name FROM email_list_contacts WHERE list_id=? AND (LOWER(consent_source) LIKE '%explicit consent%' OR LOWER(consent_source) LIKE '%user-confirmed permission%') ORDER BY id LIMIT 1000").bind(listId).all();
    const contacts = (contactsResult.results || []).filter(row => emailPattern.test(String(row.email || "")));
    if (!contacts.length) return json({ error: "This list has no valid contacts." }, 400);
    if (contacts.length > dailyLimit) return json({ error: "This campaign contains more than the configured Brevo daily limit of " + dailyLimit + " recipients. Split the list into smaller daily batches before creating the draft." }, 400);
    const html = "<!doctype html><html><body style=\"font-family:Arial,sans-serif;color:#24344f\"><main style=\"max-width:620px;margin:auto;padding:24px\"><h2>US Cable Internet</h2>" +
      message.split(/\n{2,}/).map(p => "<p>" + p.replace(/[&<>"]/g, ch => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;" }[ch])).replace(/\n/g,"<br>") + "</p>").join("") +
      (buttonUrl ? "<p><a href=\"" + buttonUrl.replace(/&/g,"&amp;").replace(/"/g,"&quot;") + "\">" + (cleanText(b.button_text,80) || "Learn more").replace(/[&<>"]/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[ch])) + "</a></p>" : "") +
      "<footer style=\"margin-top:28px;padding-top:16px;border-top:1px solid #e5e7eb;font-size:12px;color:#667085\">You are receiving this email because you opted in to updates from US Cable Internet. <a href=\"{{ unsubscribe }}\">Unsubscribe</a>.</footer></main></body></html>";
    const inserted = await db.prepare("INSERT INTO crm_campaign_jobs(list_id,campaign_name,subject,html_content,status,total_recipients) VALUES(?,?,?,?,'draft',?)")
      .bind(listId, campaignName, subject, html, contacts.length).run();
    const jobId = Number(inserted.meta && inserted.meta.last_row_id || 0);
    if (!jobId) return json({ error: "Campaign draft could not be created. Refresh the queue before retrying." }, 500);
    try {
      for (let i = 0; i < contacts.length; i += 50) {
        const statements = contacts.slice(i, i + 50).map(row =>
          db.prepare("INSERT OR IGNORE INTO crm_campaign_recipients(campaign_job_id,email,recipient_name,status) VALUES(?,?,?,'pending')")
            .bind(jobId, String(row.email).toLowerCase(), cleanText(row.name,120) || null)
        );
        await db.batch(statements);
      }
      const actual = await db.prepare("SELECT COUNT(*) AS total FROM crm_campaign_recipients WHERE campaign_job_id=?").bind(jobId).first();
      await db.prepare("UPDATE crm_campaign_jobs SET total_recipients=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(Number(actual?.total || 0), jobId).run();
      return json({ ok: true, job: { id: jobId, campaign_name: campaignName, subject, status: "draft", total_recipients: Number(actual?.total || 0) } }, 201);
    } catch {
      await db.prepare("UPDATE crm_campaign_jobs SET status='failed',last_error='Recipient snapshot was incomplete; review before retrying.',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(jobId).run();
      return json({ error: "Campaign draft was only partially saved and has been marked failed. Review the queue before creating another draft.", job_id: jobId }, 500);
    }
  }
  const match = path.match(/^\/admin\/stats\/api\/campaign-queue\/(\d+)\/(queue|cancel|process|reconcile|recover)$/);
  if (match) {
    const id = Number(match[1]), action = match[2];
    if (!Number.isSafeInteger(id) || id < 1) return json({ error: "Invalid campaign job." }, 400);
    if (method !== "POST") return json({ error: "Method not allowed." }, 405);
    if (action === "recover") {
      const result = await recoverExpiredCampaignLease(db, id);
      if (result.reason === "not_found") return json({ error: "Campaign job not found." }, 404);
      if (!result.recovered) return json({ error: "This campaign's processing lease has not expired or its state changed. Refresh the queue." }, 409);
      return json({ ok: true, status: result.status, uncertain_recipients: result.uncertainRecipients || 0, reset_recipients: result.resetRecipients || 0, message: result.status === "queued" ? "Expired preparation lease recovered. No email send had been attempted; the campaign is queued for manual continuation." : "Expired lease recovered as uncertain. Check Brevo before any retry." });
    }
    if (action === "reconcile") {
      if (!env.BREVO_API_KEY) return json({ error: "Brevo is not configured; reconnect the Worker secret before checking campaign status." }, 503);
      const job = await db.prepare("SELECT id,status,provider_campaign_id,send_attempted_at FROM crm_campaign_jobs WHERE id=?").bind(id).first();
      if (!job) return json({ error: "Campaign job not found." }, 404);
      if (job.status !== "uncertain" || !Number(job.provider_campaign_id) || !job.send_attempted_at) return json({ error: "This campaign has no uncertain Brevo send to reconcile." }, 409);
      const report = await brevoApiRequest(env, "emailCampaigns/" + Number(job.provider_campaign_id) + "?statistics=globalStats");
      if (report.error) return json({ error: "Could not read the Brevo campaign report: " + report.error }, 502);
      const brevoStatus = String(report.payload?.status || "").toLowerCase();
      const reportedSent = Number(report.payload?.statistics?.globalStats?.sent || 0);
      const expected = Number((await db.prepare("SELECT COUNT(*) AS total FROM crm_campaign_recipients WHERE campaign_job_id=? AND status='uncertain' AND provider_synced_at IS NOT NULL").bind(id).first())?.total || 0);
      if (reportedSent >= expected && expected > 0) {
        await db.batch([
          db.prepare("UPDATE crm_campaign_recipients SET status='sent',sent_at=COALESCE(sent_at,CURRENT_TIMESTAMP),last_error=NULL,updated_at=CURRENT_TIMESTAMP WHERE campaign_job_id=? AND status='uncertain' AND provider_synced_at IS NOT NULL").bind(id),
          db.prepare("UPDATE crm_campaign_jobs SET status='completed',sent_count=?,failed_count=0,completed_at=CURRENT_TIMESTAMP,last_error=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='uncertain'").bind(reportedSent, id)
        ]);
        return json({ ok: true, status: "completed", campaign_id: Number(job.provider_campaign_id), sent: reportedSent, expected_sent: expected, message: "Brevo reports " + reportedSent + " sent for " + expected + " expected recipients (provider status: " + (brevoStatus || "unknown") + "). The CRM campaign is now reconciled." });
      }
      return json({ ok: true, status: "uncertain", campaign_id: Number(job.provider_campaign_id), brevo_status: brevoStatus || "unknown", reported_sent: reportedSent, expected_sent: expected, message: brevoStatus === "suspended" ? "Brevo suspended this campaign before all recipients were sent. Resume it in Brevo after the daily quota resets, then check status again." : "Brevo has not yet confirmed a complete send. No retry was started." });
    }
    if (action === "process") {
      if (!campaignSendingEnabled(env)) return json({ error: "Campaign sending is disabled or Brevo is not configured. No emails were sent.", code: "CAMPAIGN_SENDING_DISABLED" }, 423);
      const b = await readBody(request);
      if (b.confirm_send !== true) return json({ error: "Confirm sending this queued campaign to its consented recipient snapshot." }, 400);
      const result = await processCampaignBatch(db, env, { jobId: id, leaseToken: crypto.randomUUID(), batchSize: 5, leaseSeconds: 240 });
      const status = result.ok ? 200 : result.code === "CAMPAIGN_NOT_FOUND" ? 404 : result.code === "CAMPAIGN_ALREADY_CLAIMED" || result.code === "CAMPAIGN_NOT_QUEUED" || result.code === "CAMPAIGN_SEND_UNCERTAIN" || result.code === "BREVO_SEND_UNCERTAIN" || result.code === "BREVO_SEND_NOT_VERIFIED" || result.code === "BREVO_SEND_NOT_FULLY_CONFIRMED" ? 409 : result.code === "CAMPAIGN_SENDING_DISABLED" ? 423 : 502;
      return json(result, status);
    }
    if (action === "queue") {
      const job = await db.prepare("SELECT id,status,total_recipients FROM crm_campaign_jobs WHERE id=?").bind(id).first();
      if (!job) return json({ error: "Campaign job not found." }, 404);
      if (job.status !== "draft") return json({ error: "Only draft campaigns can be queued." }, 409);
      if (Number(job.total_recipients) < 1) return json({ error: "Campaign has no recipients." }, 400);
      const updated = await db.prepare("UPDATE crm_campaign_jobs SET status='queued',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='draft'").bind(id).run();
      if (!updated.meta || updated.meta.changes !== 1) return json({ error: "Campaign changed while being queued. Refresh and try again." }, 409);
      return json({ ok: true, status: "queued", sending_enabled: false });
    }
    const result = await db.prepare("UPDATE crm_campaign_jobs SET status='cancelled',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('draft','queued')").bind(id).run();
    if (!result.meta || result.meta.changes !== 1) return json({ error: "Campaign not found or can no longer be cancelled." }, 409);
    return json({ ok: true, status: "cancelled" });
  }
  if (path === BASE || path.startsWith(BASE + "/")) return json({ error: "Method not allowed." }, 405);
  return null;
}
