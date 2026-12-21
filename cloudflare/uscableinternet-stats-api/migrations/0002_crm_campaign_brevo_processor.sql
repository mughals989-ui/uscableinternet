-- CRM Phase 1F: additive provider tracking for the manual Brevo queue processor.
ALTER TABLE crm_campaign_jobs ADD COLUMN provider_list_id INTEGER;
ALTER TABLE crm_campaign_jobs ADD COLUMN provider_campaign_id INTEGER;
ALTER TABLE crm_campaign_jobs ADD COLUMN send_attempted_at TEXT;
ALTER TABLE crm_campaign_recipients ADD COLUMN provider_synced_at TEXT;

CREATE INDEX IF NOT EXISTS idx_crm_campaign_recipients_provider_sync
  ON crm_campaign_recipients(campaign_job_id, provider_synced_at, status);
