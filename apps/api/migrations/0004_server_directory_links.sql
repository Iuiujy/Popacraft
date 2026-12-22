ALTER TABLE servers ADD COLUMN directory_enabled INTEGER NOT NULL DEFAULT 0 CHECK (directory_enabled IN (0,1));
ALTER TABLE servers ADD COLUMN resources_enabled INTEGER NOT NULL DEFAULT 0 CHECK (resources_enabled IN (0,1));
ALTER TABLE servers ADD COLUMN rewards_enabled INTEGER NOT NULL DEFAULT 0 CHECK (rewards_enabled IN (0,1));
ALTER TABLE servers ADD COLUMN join_broadcast_enabled INTEGER NOT NULL DEFAULT 0 CHECK (join_broadcast_enabled IN (0,1));
ALTER TABLE servers ADD COLUMN cover_url TEXT;
ALTER TABLE servers ADD COLUMN website_url TEXT;
ALTER TABLE servers ADD COLUMN qq_group TEXT;
CREATE TABLE IF NOT EXISTS server_resource_links (
  id TEXT PRIMARY KEY,
  server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('resource','resource_pack')),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  version TEXT NOT NULL DEFAULT '' CHECK (length(version) <= 40),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 500),
  resource_url TEXT,
  pack_url TEXT,
  contact_qq TEXT CHECK (contact_qq IS NULL OR length(contact_qq) <= 100),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK (resource_url IS NOT NULL OR pack_url IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_server_resource_links_server ON server_resource_links(server_id,created_at DESC);
