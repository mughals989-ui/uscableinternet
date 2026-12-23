import { brevoApiRequest } from "./brevo.mjs";

const MAX_BATCH_SIZE = 100;
const DEFAULT_BATCH_SIZE = 25;
const DEFAULT_LEASE_SECONDS = 120;
const MAX_LEASE_SECONDS = 600;
const BREVO_LIST_PREFIX = "CRM Campaign Job ";

export function campaignBatchOptions(options = {}) {
  const batchSize = options.batchSize == null ? DEFAULT_BATCH_SIZE : Number(options.batchSize);
  const leaseSeconds = options.leaseSeconds == null ? DEFAULT_LEASE_SECONDS : Number(options.leaseSeconds);
  const leaseToken = typeof options.leaseToken === "string" ? options.leaseToken.trim() : "";
  const jobId = Number(options.jobId);
  if (!Number.isSafeInteger(jobId) || jobId < 1) throw new TypeError("A valid campaign job ID is required.");
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > MAX_BATCH_SIZE) throw new TypeError("Campaign batch size must be between 1 and 100.");
  if (!Number.isInteger(leaseSeconds) || leaseSeconds < 30 || leaseSeconds > MAX_LEASE_SECONDS) throw new TypeError("Campaign lease must be between 30 and 600 seconds.");
  if (!leaseToken || leaseToken.length > 128 || !/^[a-zA-Z0-9._:-]+$/.test(leaseToken)) throw new TypeError("A valid opaque lease token is required.");
  return { jobId, batchSize, leaseSeconds, leaseToken };
}

export function campaignSendingEnabled(env = {}) {
  return env.CRM_CAMPAIGN_SENDING_ENABLED === "true" && !!env.BREVO_API_KEY;
}

export async function claimCampaignBatch(db, options = {}) {
  const { jobId, batchSize, leaseSeconds, leaseToken } = campaignBatchOptions(options);
  const claim = await db.prepare(
    "UPDATE crm_campaign_jobs SET status='processing',lease_token=?,lease_expires_at=datetime('now','+' || ? || ' seconds'),updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='queued' AND lease_token IS NULL"
  ).bind(leaseToken, leaseSeconds, jobId).run();
  if (!claim.meta || claim.meta.changes !== 1) return { claimed: false, reason: "not_queued_or_already_claimed", recipients: [] };

  try {
    const selected = await db.prepare(
      "SELECT id,email,recipient_name FROM crm_campaign_recipients WHERE campaign_job_id=? AND status='pending' ORDER BY id LIMIT ?"
    ).bind(jobId, batchSize).all();
    const rows = selected.results || [];
    if (!rows.length) return { claimed: true, completed: false, leaseToken, recipients: [] };

    const reservations = rows.map(row => db.prepare(
      "UPDATE crm_campaign_recipients SET status='sending',attempt_count=attempt_count+1,send_started_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND campaign_job_id=? AND status='pending' AND EXISTS (SELECT 1 FROM crm_campaign_jobs WHERE id=? AND status='processing' AND lease_token=?)"
    ).bind(row.id, jobId, jobId, leaseToken));
    const results = await db.batch(reservations);
    return { claimed: true, completed: false, leaseToken, recipients: rows.filter((row, index) => results[index]?.meta?.changes === 1) };
  } catch (error) {
    await db.prepare("UPDATE crm_campaign_jobs SET status='queued',lease_token=NULL,lease_expires_at=NULL,last_error='Batch reservation failed before Brevo contact preparation; safe to resume.',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing' AND lease_token=?").bind(jobId, leaseToken).run().catch(() => null);
    throw error;
  }
}

async function ensureCampaignList(env, db, job) {
  if (Number(job.provider_list_id) > 0) return Number(job.provider_list_id);
  const name = BREVO_LIST_PREFIX + job.id;
  const found = await brevoApiRequest(env, "contacts/lists?limit=50&offset=0");
  if (found.error) throw new Error("Could not check Brevo contact lists: " + found.error);
  const existing = (found.payload.lists || []).find(item => item.name === name);
  if (existing && Number(existing.id) > 0) {
    const id = Number(existing.id);
    await db.prepare("UPDATE crm_campaign_jobs SET provider_list_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND provider_list_id IS NULL").bind(id, job.id).run();
    return id;
  }
  const folderResult = await brevoApiRequest(env, "contacts/folders?limit=50&offset=0");
  if (folderResult.error) throw new Error("Could not read Brevo contact folders: " + folderResult.error);
  const folders = folderResult.payload.folders || [];
  if (!folders.length) throw new Error("No Brevo contact folder is available. Create one in Brevo, then resume this campaign.");
  const created = await brevoApiRequest(env, "contacts/lists", "POST", { name, folderId: Number(folders[0].id) });
  if (created.error) throw new Error("Could not create the campaign's private Brevo list: " + created.error);
  const id = Number(created.payload.id) || 0;
  if (!id) throw new Error("Brevo did not return a contact-list ID.");
  const saved = await db.prepare("UPDATE crm_campaign_jobs SET provider_list_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND provider_list_id IS NULL").bind(id, job.id).run();
  if (!saved.meta || saved.meta.changes !== 1) {
    const current = await db.prepare("SELECT provider_list_id FROM crm_campaign_jobs WHERE id=?").bind(job.id).first();
    if (Number(current?.provider_list_id) !== id) throw new Error("Brevo list was created but its ID could not be saved. Review the job before resuming.");
  }
  return id;
}

async function syncRecipient(env, db, jobId, crmListId, brevoListId, recipient) {
  const consent = await db.prepare("SELECT id FROM email_list_contacts WHERE list_id=? AND lower(email)=lower(?) AND (LOWER(consent_source) LIKE '%explicit consent%' OR LOWER(consent_source) LIKE '%user-confirmed permission%') LIMIT 1").bind(crmListId, recipient.email).first();
  if (!consent) {
    const updated = await db.prepare("UPDATE crm_campaign_recipients SET status='suppressed',last_error='Contact no longer has explicit consent in the CRM list.',updated_at=CURRENT_TIMESTAMP WHERE id=? AND campaign_job_id=? AND status='sending'").bind(recipient.id, jobId).run();
    if (!updated.meta || updated.meta.changes !== 1) throw new Error("CRM could not save the current-consent suppression result.");
    return "suppressed";
  }
  const key = encodeURIComponent(recipient.email);
  const existing = await brevoApiRequest(env, "contacts/" + key);
  if (existing.error && existing.status !== 404) throw new Error(existing.error);
  if (existing.payload?.emailBlacklisted) {
    const updated = await db.prepare("UPDATE crm_campaign_recipients SET status='suppressed',last_error='Contact is blocklisted in Brevo.',updated_at=CURRENT_TIMESTAMP WHERE id=? AND campaign_job_id=? AND status='sending'").bind(recipient.id, jobId).run();
    if (!updated.meta || updated.meta.changes !== 1) throw new Error("CRM could not save the Brevo suppression result.");
    return "suppressed";
  }
  const parts = String(recipient.recipient_name || "").trim().split(/\s+/).filter(Boolean);
  const attributes = {};
  if (parts[0]) attributes.FIRSTNAME = parts[0];
  if (parts.length > 1) attributes.LASTNAME = parts.slice(1).join(" ");
  const data = { attributes, listIds: [brevoListId] };
  const saved = existing.payload
    ? await brevoApiRequest(env, "contacts/" + key, "PUT", data)
    : await brevoApiRequest(env, "contacts", "POST", { email: recipient.email, ...data, updateEnabled: true });
  if (saved.error) throw new Error(saved.error);
  const updated = await db.prepare("UPDATE crm_campaign_recipients SET provider_synced_at=CURRENT_TIMESTAMP,last_error=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND campaign_job_id=? AND status='sending'").bind(recipient.id, jobId).run();
  if (!updated.meta || updated.meta.changes !== 1) throw new Error("CRM could not save the Brevo contact-sync result.");
  return "synced";
}

async function revalidateRecipientsBeforeSend(env, db, jobId, crmListId, brevoListId) {
  const result = await db.prepare("SELECT id,email FROM crm_campaign_recipients WHERE campaign_job_id=? AND status='sending' AND provider_synced_at IS NOT NULL ORDER BY id").bind(jobId).all();
  const recipients = result.results || [];
  // Keep final consent checks bounded but concurrent so large lists finish inside the processing lease.
  for (let i = 0; i < recipients.length; i += 8) {
    const batch = recipients.slice(i, i + 8);
    await Promise.all(batch.map(async recipient => {
      const consent = await db.prepare("SELECT id FROM email_list_contacts WHERE list_id=? AND lower(email)=lower(?) AND (LOWER(consent_source) LIKE '%explicit consent%' OR LOWER(consent_source) LIKE '%user-confirmed permission%') LIMIT 1").bind(crmListId, recipient.email).first();
      if (consent) return;
      const removed = await brevoApiRequest(env, "contacts/" + encodeURIComponent(recipient.email), "PUT", { unlinkListIds: [brevoListId] });
      if (removed.error && removed.status !== 404) throw new Error("A contact's CRM consent changed, but Brevo could not remove the contact from the campaign list.");
      const updated = await db.prepare("UPDATE crm_campaign_recipients SET status='suppressed',last_error='Explicit CRM consent was withdrawn before campaign send.',updated_at=CURRENT_TIMESTAMP WHERE id=? AND campaign_job_id=? AND status='sending'").bind(recipient.id, jobId).run();
      if (!updated.meta || updated.meta.changes !== 1) throw new Error("CRM could not save a withdrawn-consent result.");
    }));
  }
}

async function releaseForNextBatch(db, jobId, leaseToken) {
  await db.prepare("UPDATE crm_campaign_jobs SET status='queued',lease_token=NULL,lease_expires_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing' AND lease_token=?").bind(jobId, leaseToken).run();
}

async function markUncertain(db, jobId, leaseToken, message) {
  await db.batch([
    db.prepare("UPDATE crm_campaign_recipients SET status='uncertain',last_error=?,updated_at=CURRENT_TIMESTAMP WHERE campaign_job_id=? AND status='sending'").bind(message.slice(0, 220), jobId),
    db.prepare("UPDATE crm_campaign_jobs SET status='uncertain',lease_token=NULL,lease_expires_at=NULL,last_error=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing' AND lease_token=?").bind(message.slice(0, 220), jobId, leaseToken)
  ]);
}

export async function processCampaignBatch(db, env, options = {}) {
  if (!campaignSendingEnabled(env)) return { ok: false, code: "CAMPAIGN_SENDING_DISABLED", error: "Campaign sending is disabled or Brevo is not configured." };
  const { jobId, batchSize = DEFAULT_BATCH_SIZE, leaseSeconds = DEFAULT_LEASE_SECONDS, leaseToken } = campaignBatchOptions(options);
  const job = await db.prepare("SELECT * FROM crm_campaign_jobs WHERE id=?").bind(jobId).first();
  if (!job) return { ok: false, code: "CAMPAIGN_NOT_FOUND", error: "Campaign job not found." };
  if (job.status !== "queued") return { ok: false, code: "CAMPAIGN_NOT_QUEUED", error: "Only queued campaigns can be processed." };
  if (job.send_attempted_at) return { ok: false, code: "CAMPAIGN_SEND_UNCERTAIN", error: "A send was already attempted. Check Brevo before taking any further action." };

  const claim = await claimCampaignBatch(db, { jobId, batchSize, leaseSeconds, leaseToken });
  if (!claim.claimed) return { ok: false, code: "CAMPAIGN_ALREADY_CLAIMED", error: "This campaign is already being processed. Refresh the queue." };

  let listId;
  let sendAttempted = false;
  try {
    listId = await ensureCampaignList(env, db, job);
    let synced = 0, suppressed = 0, failed = 0;
    for (const recipient of claim.recipients) {
      try {
        const result = await syncRecipient(env, db, jobId, job.list_id, listId, recipient);
        if (result === "suppressed") suppressed++; else synced++;
      } catch (error) {
        failed++;
        await db.prepare("UPDATE crm_campaign_recipients SET status='pending',last_error=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND campaign_job_id=? AND status='sending'").bind(String(error?.message || "Brevo contact sync failed.").slice(0, 220), recipient.id, jobId).run();
      }
    }
    const pending = Number((await db.prepare("SELECT COUNT(*) AS total FROM crm_campaign_recipients WHERE campaign_job_id=? AND status='pending'").bind(jobId).first())?.total || 0);
    if (pending > 0 || failed > 0) {
      await releaseForNextBatch(db, jobId, leaseToken);
      return { ok: true, status: failed > 0 ? "paused" : "processing", processed: claim.recipients.length, synced, suppressed, failed, remaining: pending, message: failed > 0 ? "Preparation paused after " + failed + " contact sync failure(s). " + pending + " recipients remain pending. Review the recipient error details before retrying. No campaign email has been sent." : "Recipient preparation saved. No campaign email has been sent yet." };
    }

    await revalidateRecipientsBeforeSend(env, db, jobId, job.list_id, listId);
    const ready = Number((await db.prepare("SELECT COUNT(*) AS total FROM crm_campaign_recipients WHERE campaign_job_id=? AND status='sending' AND provider_synced_at IS NOT NULL").bind(jobId).first())?.total || 0);
    const totalSuppressed = Number((await db.prepare("SELECT COUNT(*) AS total FROM crm_campaign_recipients WHERE campaign_job_id=? AND status='suppressed'").bind(jobId).first())?.total || 0);
    if (!ready) {
      await db.prepare("UPDATE crm_campaign_jobs SET status='completed',suppressed_count=?,completed_at=CURRENT_TIMESTAMP,lease_token=NULL,lease_expires_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing' AND lease_token=?").bind(totalSuppressed, jobId, leaseToken).run();
      return { ok: true, status: "completed", sent: 0, suppressed: totalSuppressed, message: "No eligible recipients remained after Brevo suppression checks. Nothing was sent." };
    }

    const campaignName = ("CRM Job " + jobId + " - " + String(job.campaign_name || "Campaign")).slice(0, 100);
    const created = await brevoApiRequest(env, "emailCampaigns", "POST", {
      name: campaignName,
      subject: job.subject,
      sender: { name: "Cable Internet US", email: "info@uscableinternet.com" },
      replyTo: "info@uscableinternet.com",
      recipients: { listIds: [listId] },
      htmlContent: job.html_content
    });
    if (created.error) {
      await db.batch([
        db.prepare("UPDATE crm_campaign_recipients SET status='failed',last_error='Brevo campaign draft creation failed.',updated_at=CURRENT_TIMESTAMP WHERE campaign_job_id=? AND status='sending'").bind(jobId),
        db.prepare("UPDATE crm_campaign_jobs SET status='failed',failed_count=?,suppressed_count=?,last_error=?,lease_token=NULL,lease_expires_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing' AND lease_token=?").bind(ready, totalSuppressed, created.error.slice(0, 220), jobId, leaseToken)
      ]);
      return { ok: false, code: "BREVO_CAMPAIGN_CREATE_FAILED", error: "Brevo could not create the campaign draft: " + created.error };
    }
    const campaignId = Number(created.payload?.id) || 0;
    if (!campaignId) {
      await markUncertain(db, jobId, leaseToken, "Brevo created a campaign but returned no campaign ID. Manual review required.");
      return { ok: false, code: "BREVO_CAMPAIGN_ID_MISSING", error: "Brevo may have created a draft, but no campaign ID was returned. Check Brevo before retrying." };
    }
    const savedCampaign = await db.prepare("UPDATE crm_campaign_jobs SET provider_campaign_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing' AND lease_token=? AND provider_campaign_id IS NULL").bind(campaignId, jobId, leaseToken).run();
    if (!savedCampaign.meta || savedCampaign.meta.changes !== 1) {
      await markUncertain(db, jobId, leaseToken, "Brevo campaign draft exists but its ID could not be saved. Manual review required.");
      return { ok: false, code: "BREVO_CAMPAIGN_ID_SAVE_FAILED", error: "Brevo created the campaign draft, but CRM could not save its ID. Check Brevo before retrying." };
    }

    const intent = await db.prepare("UPDATE crm_campaign_jobs SET send_attempted_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing' AND lease_token=? AND send_attempted_at IS NULL").bind(jobId, leaseToken).run();
    if (!intent.meta || intent.meta.changes !== 1) {
      await markUncertain(db, jobId, leaseToken, "Send intent could not be recorded. Manual review required.");
      return { ok: false, code: "BREVO_SEND_INTENT_NOT_SAVED", error: "The send was not attempted because CRM could not record the send lock. Check Brevo before retrying." };
    }

    sendAttempted = true;
    const sent = await brevoApiRequest(env, "emailCampaigns/" + campaignId + "/sendNow", "POST", {});
    if (sent.error) {
      await markUncertain(db, jobId, leaseToken, "Brevo send result is ambiguous: " + sent.error);
      return { ok: false, code: "BREVO_SEND_UNCERTAIN", campaign_id: campaignId, error: "Brevo did not confirm the send. The campaign is marked uncertain to prevent duplicates. Check Brevo campaign " + campaignId + " before any retry." };
    }
    const report = await brevoApiRequest(env, "emailCampaigns/" + campaignId + "?statistics=globalStats");
    if (report.error) {
      await markUncertain(db, jobId, leaseToken, "Brevo accepted the send request but final campaign status could not be verified.");
      return { ok: false, code: "BREVO_SEND_NOT_VERIFIED", campaign_id: campaignId, error: "Brevo accepted the send request, but CRM could not verify the final status. The job is marked uncertain; check campaign " + campaignId + " in Brevo before retrying." };
    }
    const brevoStatus = String(report.payload?.status || "").toLowerCase();
    const reportedSent = Number(report.payload?.statistics?.globalStats?.sent || 0);
    if (brevoStatus !== "sent" || reportedSent < ready) {
      await db.batch([
        db.prepare("UPDATE crm_campaign_recipients SET status='uncertain',last_error='Brevo send accepted; final recipient count is not fully confirmed.',updated_at=CURRENT_TIMESTAMP WHERE campaign_job_id=? AND status='sending'").bind(jobId),
        db.prepare("UPDATE crm_campaign_jobs SET status='uncertain',sent_count=?,suppressed_count=?,last_error=?,lease_token=NULL,lease_expires_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing' AND lease_token=?").bind(reportedSent, totalSuppressed, ("Brevo status " + (brevoStatus || "unknown") + "; reported " + reportedSent + " of " + ready + " sends. Check Brevo before retrying.").slice(0, 220), jobId, leaseToken)
      ]);
      return { ok: false, code: "BREVO_SEND_NOT_FULLY_CONFIRMED", campaign_id: campaignId, brevo_status: brevoStatus || "unknown", reported_sent: reportedSent, expected_sent: ready, error: "Brevo has not confirmed that every recipient was sent. The job is marked uncertain to prevent duplicates; check the campaign in Brevo." };
    }
    await db.batch([
      db.prepare("UPDATE crm_campaign_recipients SET status='sent',sent_at=CURRENT_TIMESTAMP,last_error=NULL,updated_at=CURRENT_TIMESTAMP WHERE campaign_job_id=? AND status='sending' AND provider_synced_at IS NOT NULL").bind(jobId),
      db.prepare("UPDATE crm_campaign_jobs SET status='completed',sent_count=?,suppressed_count=?,completed_at=CURRENT_TIMESTAMP,lease_token=NULL,lease_expires_at=NULL,last_error=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing' AND lease_token=?").bind(ready, totalSuppressed, jobId, leaseToken)
    ]);
    return { ok: true, status: "completed", campaign_id: campaignId, sent: ready, suppressed: totalSuppressed, message: "Brevo accepted the campaign send request." };
  } catch (error) {
    const message = String(error?.message || "Brevo recipient preparation failed.").slice(0, 220);
    if (sendAttempted) await markUncertain(db, jobId, leaseToken, "Brevo send outcome is ambiguous: " + message);
    else {
      await db.prepare("UPDATE crm_campaign_recipients SET status=CASE WHEN provider_synced_at IS NULL THEN 'pending' ELSE status END,last_error=?,updated_at=CURRENT_TIMESTAMP WHERE campaign_job_id=? AND status='sending' AND provider_synced_at IS NULL").bind(message, jobId).run();
      await releaseForNextBatch(db, jobId, leaseToken);
    }
    return { ok: false, code: sendAttempted ? "BREVO_SEND_UNCERTAIN" : "BREVO_PREPARATION_FAILED", error: message };
  }
}

export async function recoverExpiredCampaignLease(db, jobIdValue) {
  const jobId = Number(jobIdValue);
  if (!Number.isSafeInteger(jobId) || jobId < 1) throw new TypeError("A valid campaign job ID is required.");
  const job = await db.prepare("SELECT id,status,lease_expires_at,send_attempted_at,provider_campaign_id FROM crm_campaign_jobs WHERE id=?").bind(jobId).first();
  if (!job) return { recovered: false, reason: "not_found" };
  if (job.status !== "processing" || !job.lease_expires_at) return { recovered: false, reason: "lease_not_expired" };
  const leaseExpired = await db.prepare("SELECT CASE WHEN datetime(?)<=CURRENT_TIMESTAMP THEN 1 ELSE 0 END AS expired").bind(job.lease_expires_at).first();
  if (Number(leaseExpired?.expired) !== 1) return { recovered: false, reason: "lease_not_expired" };
  const sendMayHaveStarted = !!job.send_attempted_at || Number(job.provider_campaign_id) > 0;
  if (sendMayHaveStarted) {
    const results = await db.batch([
      db.prepare("UPDATE crm_campaign_recipients SET status='uncertain',last_error='Processing lease expired after a Brevo campaign may have been created or sent; check Brevo before retrying.',updated_at=CURRENT_TIMESTAMP WHERE campaign_job_id=? AND status='sending' AND EXISTS (SELECT 1 FROM crm_campaign_jobs WHERE id=? AND status='processing' AND lease_expires_at<=CURRENT_TIMESTAMP)").bind(jobId, jobId),
      db.prepare("UPDATE crm_campaign_jobs SET status='uncertain',lease_token=NULL,lease_expires_at=NULL,last_error='Processing lease expired after a Brevo campaign may have been created or sent; manual Brevo review required.',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing' AND lease_expires_at<=CURRENT_TIMESTAMP").bind(jobId)
    ]);
    return { recovered: Number(results?.[1]?.meta?.changes || 0) === 1, status: "uncertain", uncertainRecipients: Number(results?.[0]?.meta?.changes || 0) };
  }
  const results = await db.batch([
    db.prepare("UPDATE crm_campaign_recipients SET status=CASE WHEN provider_synced_at IS NULL THEN 'pending' ELSE 'sending' END,last_error=CASE WHEN provider_synced_at IS NULL THEN 'Recovered after an expired preparation lease; safe to retry contact preparation.' ELSE NULL END,updated_at=CURRENT_TIMESTAMP WHERE campaign_job_id=? AND status='sending' AND EXISTS (SELECT 1 FROM crm_campaign_jobs WHERE id=? AND status='processing' AND lease_expires_at<=CURRENT_TIMESTAMP AND send_attempted_at IS NULL AND provider_campaign_id IS NULL)").bind(jobId, jobId),
    db.prepare("UPDATE crm_campaign_jobs SET status='queued',lease_token=NULL,lease_expires_at=NULL,last_error='Expired preparation lease recovered. No Brevo campaign send had been attempted; remaining preparation can be resumed manually.',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing' AND lease_expires_at<=CURRENT_TIMESTAMP AND send_attempted_at IS NULL AND provider_campaign_id IS NULL").bind(jobId)
  ]);
  return { recovered: Number(results?.[1]?.meta?.changes || 0) === 1, status: "queued", resetRecipients: Number(results?.[0]?.meta?.changes || 0) };
}
export async function renewCampaignLease(db, options = {}) {
  const { jobId, leaseSeconds, leaseToken } = campaignBatchOptions({ ...options, batchSize: 1 });
  const result = await db.prepare("UPDATE crm_campaign_jobs SET lease_expires_at=datetime('now','+' || ? || ' seconds'),updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing' AND lease_token=? AND lease_expires_at>CURRENT_TIMESTAMP").bind(leaseSeconds, jobId, leaseToken).run();
  return { renewed: !!result.meta && result.meta.changes === 1 };
}

export const CAMPAIGN_PROCESSOR_LIMITS = Object.freeze({
  defaultBatchSize: DEFAULT_BATCH_SIZE,
  maxBatchSize: MAX_BATCH_SIZE,
  defaultLeaseSeconds: DEFAULT_LEASE_SECONDS,
  maxLeaseSeconds: MAX_LEASE_SECONDS
});
