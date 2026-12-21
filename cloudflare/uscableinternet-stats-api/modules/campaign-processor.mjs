/**
 * Phase 1E: durable, bounded campaign work reservation.
 *
 * This module deliberately has no provider integration. It reserves recipients
 * for a future explicitly activated sender; the public process route remains
 * disabled until that separate approval.
 */
const MAX_BATCH_SIZE = 100;
const DEFAULT_BATCH_SIZE = 25;
const DEFAULT_LEASE_SECONDS = 120;
const MAX_LEASE_SECONDS = 600;

export function campaignBatchOptions(options = {}) {
  const batchSize = options.batchSize == null ? DEFAULT_BATCH_SIZE : Number(options.batchSize);
  const leaseSeconds = options.leaseSeconds == null ? DEFAULT_LEASE_SECONDS : Number(options.leaseSeconds);
  const leaseToken = typeof options.leaseToken === "string" ? options.leaseToken.trim() : "";
  const jobId = Number(options.jobId);
  if (!Number.isSafeInteger(jobId) || jobId < 1) throw new TypeError("A valid campaign job ID is required.");
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > MAX_BATCH_SIZE) {
    throw new TypeError("Campaign batch size must be between 1 and 100.");
  }
  if (!Number.isInteger(leaseSeconds) || leaseSeconds < 30 || leaseSeconds > MAX_LEASE_SECONDS) {
    throw new TypeError("Campaign lease must be between 30 and 600 seconds.");
  }
  if (!leaseToken || leaseToken.length > 128 || !/^[a-zA-Z0-9._:-]+$/.test(leaseToken)) {
    throw new TypeError("A valid opaque lease token is required.");
  }
  return { jobId, batchSize, leaseSeconds, leaseToken };
}

/**
 * Atomically reserve one bounded batch from a queued job.
 * Only queued jobs can be claimed. Expired in-flight work is handled by
 * recoverExpiredCampaignLease and becomes uncertain, never automatically retried.
 */
export async function claimCampaignBatch(db, options = {}) {
  const { jobId, batchSize, leaseSeconds, leaseToken } = campaignBatchOptions(options);
  const claim = await db.prepare(
    "UPDATE crm_campaign_jobs SET status='processing',lease_token=?,lease_expires_at=datetime('now','+' || ? || ' seconds'),updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='queued' AND lease_token IS NULL"
  ).bind(leaseToken, leaseSeconds, jobId).run();
  if (!claim.meta || claim.meta.changes !== 1) {
    return { claimed: false, reason: "not_queued_or_already_claimed", recipients: [] };
  }

  const selected = await db.prepare(
    "SELECT id,email,recipient_name FROM crm_campaign_recipients WHERE campaign_job_id=? AND status='pending' ORDER BY id LIMIT ?"
  ).bind(jobId, batchSize).all();
  const rows = selected.results || [];
  if (!rows.length) {
    await db.prepare(
      "UPDATE crm_campaign_jobs SET status='completed',completed_at=CURRENT_TIMESTAMP,lease_token=NULL,lease_expires_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing' AND lease_token=?"
    ).bind(jobId, leaseToken).run();
    return { claimed: true, completed: true, recipients: [] };
  }

  const reservations = rows.map(row => db.prepare(
    "UPDATE crm_campaign_recipients SET status='sending',attempt_count=attempt_count+1,send_started_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND campaign_job_id=? AND status='pending' AND EXISTS (SELECT 1 FROM crm_campaign_jobs WHERE id=? AND status='processing' AND lease_token=?)"
  ).bind(row.id, jobId, jobId, leaseToken));
  const results = await db.batch(reservations);
  const recipients = rows.filter((row, index) => results[index]?.meta?.changes === 1);
  return { claimed: true, completed: false, leaseToken, recipients };
}

/**
 * An expired lease is a human-review boundary, not a retry opportunity.
 * The D1 batch atomically marks in-flight recipients uncertain and the job
 * uncertain; pending recipients remain pending for an owner-reviewed recovery.
 */
export async function recoverExpiredCampaignLease(db, jobIdValue) {
  const jobId = Number(jobIdValue);
  if (!Number.isSafeInteger(jobId) || jobId < 1) throw new TypeError("A valid campaign job ID is required.");
  const results = await db.batch([
    db.prepare(
      "UPDATE crm_campaign_recipients SET status='uncertain',last_error='Lease expired during processing; manual review required.',updated_at=CURRENT_TIMESTAMP WHERE campaign_job_id=? AND status='sending' AND EXISTS (SELECT 1 FROM crm_campaign_jobs WHERE id=? AND status='processing' AND lease_expires_at<=CURRENT_TIMESTAMP)"
    ).bind(jobId, jobId),
    db.prepare(
      "UPDATE crm_campaign_jobs SET status='uncertain',lease_token=NULL,lease_expires_at=NULL,last_error='Processing lease expired; in-flight recipients require manual review.',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing' AND lease_expires_at<=CURRENT_TIMESTAMP"
    ).bind(jobId)
  ]);
  return { recovered: Number(results?.[1]?.meta?.changes || 0) === 1, uncertainRecipients: Number(results?.[0]?.meta?.changes || 0) };
}

export async function renewCampaignLease(db, options = {}) {
  const { jobId, leaseSeconds, leaseToken } = campaignBatchOptions({ ...options, batchSize: 1 });
  const result = await db.prepare(
    "UPDATE crm_campaign_jobs SET lease_expires_at=datetime('now','+' || ? || ' seconds'),updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing' AND lease_token=? AND lease_expires_at>CURRENT_TIMESTAMP"
  ).bind(leaseSeconds, jobId, leaseToken).run();
  return { renewed: !!result.meta && result.meta.changes === 1 };
}

export const CAMPAIGN_PROCESSOR_LIMITS = Object.freeze({
  defaultBatchSize: DEFAULT_BATCH_SIZE,
  maxBatchSize: MAX_BATCH_SIZE,
  defaultLeaseSeconds: DEFAULT_LEASE_SECONDS,
  maxLeaseSeconds: MAX_LEASE_SECONDS
});
