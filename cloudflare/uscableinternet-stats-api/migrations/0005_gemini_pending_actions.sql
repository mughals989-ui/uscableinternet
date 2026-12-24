CREATE TABLE IF NOT EXISTS crm_ai_pending_actions (
  id TEXT PRIMARY KEY,
  action_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TEXT NOT NULL,
  consumed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_crm_ai_pending_actions_expiry ON crm_ai_pending_actions(expires_at);
