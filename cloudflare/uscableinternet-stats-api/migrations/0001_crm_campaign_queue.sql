-- CRM Phase 1C: durable campaign queue foundation.
-- Additive and retry-safe. This file is proposed only; do not apply to production
-- without the owner's explicit approval.
CREATE TABLE IF NOT EXISTS crm_campaign_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  list_id INTEGER NOT NULL REFERENCES email_lists(id),
  campaign_name TEXT NOT NULL,
  subject TEXT NOT NULL,
  html_content TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','queued','processing','completed','failed','uncertain','cancelled')),
  total_recipients INTEGER NOT NULL DEFAULT 0,
  sent_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  suppressed_count INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  lease_token TEXT,
  lease_expires_at TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_crm_campaign_jobs_queue
  ON crm_campaign_jobs(status, next_attempt_at, id);

CREATE TABLE IF NOT EXISTS crm_campaign_recipients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  campaign_job_id INTEGER NOT NULL REFERENCES crm_campaign_jobs(id) ON DELETE CASCADE,
  email TEXT NOT NULL COLLATE NOCASE,
  recipient_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','sending','sent','failed','uncertain','suppressed')),
  attempt_count INTEGER NOT NULL DEFAULT 0,
  send_started_at TEXT,
  sent_at TEXT,
  provider_message_id TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(campaign_job_id, email)
);

CREATE INDEX IF NOT EXISTS idx_crm_campaign_recipients_work
  ON crm_campaign_recipients(campaign_job_id, status, id);
