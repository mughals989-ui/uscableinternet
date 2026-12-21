-- CRM Phase 3: reversible lead archiving.
-- Additive only: preserves existing leads, activities, and tasks.
ALTER TABLE leads ADD COLUMN archived_at TEXT;
CREATE INDEX idx_leads_archived_status ON leads(archived_at, status);
