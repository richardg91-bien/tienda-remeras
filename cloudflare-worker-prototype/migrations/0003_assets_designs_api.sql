PRAGMA foreign_keys = ON;

-- Add only API metadata needed to preserve the legacy asset/design response
-- shape. Image bytes stay in private R2 objects; only their keys/metadata live here.
ALTER TABLE design_assets ADD COLUMN image_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE design_assets ADD COLUMN width INTEGER NOT NULL DEFAULT 0 CHECK (width >= 0);
ALTER TABLE design_assets ADD COLUMN height INTEGER NOT NULL DEFAULT 0 CHECK (height >= 0);
ALTER TABLE design_assets ADD COLUMN format TEXT NOT NULL DEFAULT '';
ALTER TABLE design_assets ADD COLUMN formats TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(formats));
CREATE INDEX IF NOT EXISTS idx_design_assets_hash ON design_assets(image_hash) WHERE image_hash <> '';

ALTER TABLE community_designs ADD COLUMN image_meta TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(image_meta));
ALTER TABLE community_designs ADD COLUMN tags TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tags));
ALTER TABLE community_designs ADD COLUMN category TEXT NOT NULL DEFAULT 'otro';
ALTER TABLE community_designs ADD COLUMN status TEXT NOT NULL DEFAULT 'pending'
  CHECK (status IN ('pending', 'approved', 'rejected'));
CREATE INDEX IF NOT EXISTS idx_community_designs_gallery
  ON community_designs(is_public, status, category, created_at DESC);
