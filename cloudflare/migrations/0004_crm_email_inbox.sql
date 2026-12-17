-- Store incoming and outgoing one-to-one email messages for the private CRM inbox.
CREATE TABLE IF NOT EXISTS email_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  direction TEXT NOT NULL CHECK (direction IN ('inbound','outbound')),
  sender_email TEXT NOT NULL,
  recipient_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body_text TEXT NOT NULL DEFAULT '',
  message_id TEXT,
  in_reply_to TEXT,
  references_header TEXT,
  thread_id TEXT,
  status TEXT NOT NULL DEFAULT 'received',
  is_read INTEGER NOT NULL DEFAULT 0,
  received_at TEXT,
  sent_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_email_messages_message_id
  ON email_messages(message_id) WHERE message_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_email_messages_thread
  ON email_messages(thread_id, id);
CREATE INDEX IF NOT EXISTS idx_email_messages_inbox
  ON email_messages(direction, is_read, received_at);
