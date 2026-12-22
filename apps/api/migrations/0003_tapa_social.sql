PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS account_privacy (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  profile_visibility TEXT NOT NULL DEFAULT 'public'
    CHECK (profile_visibility IN ('public', 'friends', 'private')),
  online_visibility TEXT NOT NULL DEFAULT 'friends'
    CHECK (online_visibility IN ('everyone', 'friends', 'nobody')),
  last_seen_visibility TEXT NOT NULL DEFAULT 'friends'
    CHECK (last_seen_visibility IN ('everyone', 'friends', 'nobody')),
  friend_request_policy TEXT NOT NULL DEFAULT 'everyone'
    CHECK (friend_request_policy IN ('everyone', 'nobody')),
  message_policy TEXT NOT NULL DEFAULT 'friends'
    CHECK (message_policy IN ('everyone', 'friends', 'nobody')),
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS friend_requests (
  id TEXT PRIMARY KEY,
  sender_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  recipient_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled', 'expired')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  CHECK (sender_id <> recipient_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_friend_requests_one_pending_direction
  ON friend_requests(sender_id, recipient_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_friend_requests_inbox
  ON friend_requests(recipient_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_friend_requests_outbox
  ON friend_requests(sender_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS friendships (
  account_low TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  account_high TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  CHECK (account_low < account_high),
  PRIMARY KEY (account_low, account_high)
);

CREATE TABLE IF NOT EXISTS account_blocks (
  blocker_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  CHECK (blocker_id <> blocked_id),
  PRIMARY KEY (blocker_id, blocked_id)
);
CREATE INDEX IF NOT EXISTS idx_account_blocks_blocked ON account_blocks(blocked_id, blocker_id);

CREATE TABLE IF NOT EXISTS direct_conversations (
  id TEXT PRIMARY KEY,
  account_low TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  account_high TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK (account_low < account_high),
  UNIQUE (account_low, account_high)
);

CREATE TABLE IF NOT EXISTS conversation_members (
  conversation_id TEXT NOT NULL REFERENCES direct_conversations(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  joined_at INTEGER NOT NULL,
  last_read_at INTEGER,
  muted_until INTEGER,
  PRIMARY KEY (conversation_id, account_id)
);
CREATE INDEX IF NOT EXISTS idx_conversation_members_account
  ON conversation_members(account_id, conversation_id);

CREATE TABLE IF NOT EXISTS direct_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES direct_conversations(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at INTEGER NOT NULL,
  edited_at INTEGER,
  deleted_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_direct_messages_conversation
  ON direct_messages(conversation_id, created_at DESC, id);

CREATE TABLE IF NOT EXISTS message_reports (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL REFERENCES direct_messages(id) ON DELETE CASCADE,
  reporter_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 3 AND 500),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'reviewing', 'actioned', 'dismissed')),
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  UNIQUE (message_id, reporter_id)
);
CREATE INDEX IF NOT EXISTS idx_message_reports_queue
  ON message_reports(status, created_at);
