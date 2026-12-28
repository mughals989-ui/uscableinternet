-- Add mailbox folders and a durable suppression ledger for CRM marketing opt-outs.
ALTER TABLE email_messages ADD COLUMN mailbox_folder TEXT NOT NULL DEFAULT 'inbox';
UPDATE email_messages SET mailbox_folder='sent' WHERE direction='outbound';
CREATE INDEX IF NOT EXISTS idx_email_messages_folder
  ON email_messages(mailbox_folder, received_at, sent_at);
CREATE TABLE IF NOT EXISTS email_unsubscribes (
  email TEXT PRIMARY KEY COLLATE NOCASE,
  source TEXT NOT NULL DEFAULT 'CRM',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
