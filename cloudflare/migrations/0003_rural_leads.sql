CREATE TABLE IF NOT EXISTS rural_leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  zip TEXT NOT NULL,
  service TEXT NOT NULL,
  context TEXT,
  consent INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_rural_leads_created_at ON rural_leads(created_at);
