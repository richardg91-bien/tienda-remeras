PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS design_assets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  bytes INTEGER NOT NULL CHECK (bytes >= 0),
  category TEXT NOT NULL DEFAULT 'general',
  subcategory TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tags)),
  license TEXT NOT NULL DEFAULT 'unknown',
  metadata TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata)),
  is_public INTEGER NOT NULL DEFAULT 0 CHECK (is_public IN (0, 1)),
  uploaded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  image_hash TEXT NOT NULL DEFAULT '',
  width INTEGER NOT NULL DEFAULT 0 CHECK (width >= 0),
  height INTEGER NOT NULL DEFAULT 0 CHECK (height >= 0),
  format TEXT NOT NULL DEFAULT '',
  formats TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(formats)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_design_assets_visibility_category
  ON design_assets(is_public, category, subcategory);
CREATE INDEX IF NOT EXISTS idx_design_assets_hash
  ON design_assets(image_hash) WHERE image_hash <> '';

CREATE TABLE IF NOT EXISTS community_designs (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT REFERENCES design_projects(id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  description TEXT NOT NULL DEFAULT '',
  preview_object_key TEXT NOT NULL DEFAULT '',
  product_ref TEXT NOT NULL REFERENCES product_models(id),
  design_data TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(design_data)),
  is_public INTEGER NOT NULL DEFAULT 0 CHECK (is_public IN (0, 1)),
  likes INTEGER NOT NULL DEFAULT 0 CHECK (likes >= 0),
  views INTEGER NOT NULL DEFAULT 0 CHECK (views >= 0),
  image_meta TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(image_meta)),
  tags TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tags)),
  category TEXT NOT NULL DEFAULT 'otro',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_community_designs_public_created
  ON community_designs(is_public, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_community_designs_owner_created
  ON community_designs(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_community_designs_gallery
  ON community_designs(is_public, status, category, created_at DESC);
