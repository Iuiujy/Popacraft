ALTER TABLE direct_messages ADD COLUMN client_nonce TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_direct_messages_sender_nonce
  ON direct_messages(conversation_id,sender_id,client_nonce)
  WHERE client_nonce IS NOT NULL;

CREATE TABLE IF NOT EXISTS account_presence (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'online' CHECK (status IN ('online','away','busy','offline')),
  last_seen_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_account_presence_expiry ON account_presence(expires_at);

ALTER TABLE servers ADD COLUMN directory_description TEXT NOT NULL DEFAULT '';
ALTER TABLE servers ADD COLUMN server_address TEXT;
ALTER TABLE servers ADD COLUMN game_version TEXT NOT NULL DEFAULT '';
ALTER TABLE servers ADD COLUMN loader TEXT NOT NULL DEFAULT 'fabric' CHECK (loader IN ('fabric','forge','neoforge','vanilla','other'));
ALTER TABLE servers ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE servers ADD COLUMN region TEXT NOT NULL DEFAULT '';
ALTER TABLE servers ADD COLUMN listing_state TEXT NOT NULL DEFAULT 'draft'
  CHECK (listing_state IN ('draft','published','under_review','suspended','removed'));
CREATE INDEX IF NOT EXISTS idx_servers_directory
  ON servers(listing_state,directory_enabled,name COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS server_favorites (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(account_id,server_id)
);
CREATE TABLE IF NOT EXISTS server_recent_plays (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
  last_played_at INTEGER NOT NULL,
  play_count INTEGER NOT NULL DEFAULT 1 CHECK (play_count >= 1),
  PRIMARY KEY(account_id,server_id)
);
CREATE INDEX IF NOT EXISTS idx_server_recent_account ON server_recent_plays(account_id,last_played_at DESC);

CREATE TABLE IF NOT EXISTS server_reports (
  id TEXT PRIMARY KEY,
  server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
  reporter_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 3 AND 500),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewing','actioned','dismissed')),
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  UNIQUE(server_id,reporter_id)
);
CREATE INDEX IF NOT EXISTS idx_server_reports_queue ON server_reports(status,created_at);

CREATE TABLE IF NOT EXISTS account_roles (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('moderator','administrator')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY(account_id,role)
);
CREATE TABLE IF NOT EXISTS moderation_actions (
  id TEXT PRIMARY KEY,
  moderator_id TEXT NOT NULL REFERENCES accounts(id),
  subject_type TEXT NOT NULL CHECK (subject_type IN ('server','message','post','account')),
  subject_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (length(action) BETWEEN 3 AND 40),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 3 AND 500),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_moderation_actions_subject ON moderation_actions(subject_type,subject_id,created_at DESC);
