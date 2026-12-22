CREATE TABLE IF NOT EXISTS moderation_appeals (
  id TEXT PRIMARY KEY,
  action_id TEXT NOT NULL REFERENCES moderation_actions(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 3 AND 1000),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewing','accepted','rejected')),
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  resolved_by TEXT REFERENCES accounts(id),
  resolution_note TEXT,
  UNIQUE(action_id,account_id)
);
CREATE INDEX IF NOT EXISTS idx_moderation_appeals_queue ON moderation_appeals(status,created_at);
