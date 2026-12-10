PRAGMA foreign_keys = OFF;
BEGIN TRANSACTION;

CREATE TABLE design_library_assets_next (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
  category TEXT NOT NULL CHECK (length(category) BETWEEN 1 AND 80),
  subcategory TEXT NOT NULL DEFAULT '' CHECK (length(subcategory) <= 100),
  tags TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tags)),
  format TEXT NOT NULL CHECK (format IN ('png', 'jpg', 'jpeg', 'webp', 'svg')),
  object_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  favorite INTEGER NOT NULL DEFAULT 0 CHECK (favorite IN (0, 1)),
  provenance TEXT NOT NULL DEFAULT '' CHECK (length(provenance) <= 500),
  license_status TEXT NOT NULL CHECK (license_status IN ('own', 'commercial_authorized', 'inspiration', 'pending', 'pending_verification', 'restricted')),
  bytes INTEGER NOT NULL CHECK (bytes > 0),
  license_evidence_key TEXT,
  license_evidence_sha256 TEXT,
  license_evidence_type TEXT,
  license_verified_at TEXT,
  license_verified_by TEXT REFERENCES users(id)
);

INSERT INTO design_library_assets_next (
  id, owner_id, name, category, subcategory, tags, format, object_key, created_at,
  favorite, provenance, license_status, bytes
)
SELECT id, owner_id, name, category, subcategory, tags, format, object_key, created_at,
  favorite, provenance, license_status, bytes
FROM design_library_assets;

DROP TABLE design_library_assets;
ALTER TABLE design_library_assets_next RENAME TO design_library_assets;

CREATE INDEX idx_design_library_owner_category
  ON design_library_assets(owner_id, category, subcategory, created_at DESC);
CREATE INDEX idx_design_library_owner_favorite
  ON design_library_assets(owner_id, favorite, created_at DESC);

COMMIT;
PRAGMA foreign_keys = ON;
