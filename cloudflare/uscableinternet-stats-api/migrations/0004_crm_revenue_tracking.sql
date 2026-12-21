-- CRM Phase 6: lead deal value and won-date reporting.
-- Additive only; existing leads retain a zero-value default.
ALTER TABLE leads ADD COLUMN deal_value_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE leads ADD COLUMN won_at TEXT;
CREATE INDEX idx_leads_status_won ON leads(status, won_at);
