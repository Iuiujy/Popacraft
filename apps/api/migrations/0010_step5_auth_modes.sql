-- Step 5: password-only offline accounts and first-class Minecraft Java sign-in.
ALTER TABLE accounts ADD COLUMN auth_method TEXT NOT NULL DEFAULT 'offline'
  CHECK (auth_method IN ('offline','minecraft'));

CREATE TABLE IF NOT EXISTS minecraft_login_states (
  state_hash TEXT PRIMARY KEY,
  code_verifier TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_minecraft_login_states_expiry ON minecraft_login_states(expires_at);

CREATE TABLE IF NOT EXISTS auth_login_tickets (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_login_tickets_expiry ON auth_login_tickets(expires_at);

-- Existing accounts remain usable as offline credential accounts; no email delivery is required.
