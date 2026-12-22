CREATE TABLE IF NOT EXISTS external_identities (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('minecraft_java')),
  subject_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  linked_at INTEGER NOT NULL,
  UNIQUE(provider,subject_id),
  UNIQUE(account_id,provider)
);
CREATE INDEX IF NOT EXISTS idx_external_identities_account ON external_identities(account_id);

CREATE TABLE IF NOT EXISTS oauth_states (
  state_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('microsoft_minecraft')),
  code_verifier TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_oauth_states_expiry ON oauth_states(expires_at);

ALTER TABLE email_outbox ADD COLUMN last_error TEXT;
