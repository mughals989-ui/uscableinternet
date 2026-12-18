-- CRM-managed Brevo email audiences. Only contacts with explicit marketing consent are stored here.
CREATE TABLE IF NOT EXISTS email_lists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  brevo_list_id INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS email_list_contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  list_id INTEGER NOT NULL REFERENCES email_lists(id) ON DELETE CASCADE,
  email TEXT NOT NULL COLLATE NOCASE,
  name TEXT,
  consent_source TEXT NOT NULL DEFAULT 'CSV import',
  added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(list_id, email)
);
CREATE INDEX IF NOT EXISTS idx_email_list_contacts_list
  ON email_list_contacts(list_id, added_at DESC);
