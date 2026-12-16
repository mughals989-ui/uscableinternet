-- Free live chat conversations and messages for the public site and Access-protected CRM.
-- Visitor credentials are stored as SHA-256 hashes; raw chat tokens stay in the visitor's sessionStorage.
CREATE TABLE IF NOT EXISTS chat_conversations (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  visitor_name TEXT,
  visitor_email TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  unread_for_admin INTEGER NOT NULL DEFAULT 1,
  last_message TEXT NOT NULL,
  last_sender TEXT NOT NULL CHECK (last_sender IN ('visitor','admin')),
  last_message_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_visitor_message_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_chat_conversations_status_recent
  ON chat_conversations(status, last_message_at DESC);

CREATE INDEX IF NOT EXISTS idx_chat_conversations_recent
  ON chat_conversations(last_message_at DESC);

CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL,
  sender TEXT NOT NULL CHECK (sender IN ('visitor','admin')),
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_conversation_id
  ON chat_messages(conversation_id, id);
