PRAGMA foreign_keys = ON;

-- Catalog data and user designs are stored as structured D1 records. Binary
-- media belongs in R2; these tables contain only object keys and metadata.
CREATE TABLE IF NOT EXISTS product_variants (
  id TEXT PRIMARY KEY,
  product_model_id TEXT NOT NULL REFERENCES product_models(id) ON DELETE CASCADE,
  sku TEXT NOT NULL DEFAULT '',
  options TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(options)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_product_variants_model_active
  ON product_variants(product_model_id, active);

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
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_design_assets_visibility_category
  ON design_assets(is_public, category, subcategory);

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
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_community_designs_public_created
  ON community_designs(is_public, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_community_designs_owner_created
  ON community_designs(owner_id, created_at DESC);

-- Product model seeds mirror the established catalog migration. Values are
-- technical defaults from the repository and require supplier confirmation.
INSERT OR IGNORE INTO product_models
  (id, category, name, variant_schema, print_surfaces, production_template, active, created_at, updated_at)
VALUES
  ('mug-standard', 'sublimacion', 'Taza estándar',
   '{"capacityMl":350,"colors":[]}',
   '[{"id":"wrap","label":"Área envolvente","widthMm":200,"heightMm":90,"curved":true}]',
   '{"resolutionDpi":300,"bleedMm":2,"safeMarginMm":5,"format":"PNG","colorMode":"sRGB"}',
   1, '2026-11-27T00:00:00.000Z', '2026-11-27T00:00:00.000Z'),
  ('plate-standard', 'sublimacion', 'Plato estándar',
   '{"diameterMm":200}',
   '[{"id":"top","label":"Cara superior","diameterMm":180}]',
   '{"resolutionDpi":300,"bleedMm":3,"safeMarginMm":5,"format":"PNG","colorMode":"sRGB"}',
   1, '2026-11-27T00:00:00.000Z', '2026-11-27T00:00:00.000Z'),
  ('bottle-standard', 'sublimacion', 'Botella estándar',
   '{"capacityMl":600,"colors":[]}',
   '[{"id":"wrap","label":"Área envolvente","widthMm":210,"heightMm":140,"curved":true}]',
   '{"resolutionDpi":300,"bleedMm":2,"safeMarginMm":5,"format":"PNG","colorMode":"sRGB"}',
   1, '2026-11-27T00:00:00.000Z', '2026-11-27T00:00:00.000Z'),
  ('glass-standard', 'sublimacion', 'Vaso estándar',
   '{"capacitiesMl":[350,500],"colors":[]}',
   '[{"id":"wrap","label":"Área envolvente","widthMm":190,"heightMm":110,"curved":true}]',
   '{"resolutionDpi":300,"bleedMm":2,"safeMarginMm":5,"format":"PNG","colorMode":"sRGB"}',
   1, '2026-11-27T00:00:00.000Z', '2026-11-27T00:00:00.000Z'),
  ('cooler-standard', 'sublimacion', 'Cooler estándar',
   '{"capacitiesMl":[350,473],"colors":[]}',
   '[{"id":"wrap","label":"Área envolvente","widthMm":240,"heightMm":105,"curved":true}]',
   '{"resolutionDpi":300,"bleedMm":2,"safeMarginMm":5,"format":"PNG","colorMode":"sRGB"}',
   1, '2026-11-27T00:00:00.000Z', '2026-11-27T00:00:00.000Z');
