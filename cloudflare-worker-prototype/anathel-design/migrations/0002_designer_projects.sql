PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS product_models (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('textil', 'sublimacion')),
  name TEXT NOT NULL,
  variant_schema TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(variant_schema)),
  print_surfaces TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(print_surfaces)),
  production_template TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(production_template)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_product_models_active_category_name
  ON product_models(active, category, name);

CREATE TABLE IF NOT EXISTS design_projects (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Proyecto sin título' CHECK (length(name) <= 120),
  product_ref TEXT NOT NULL DEFAULT 'tee-classic' REFERENCES product_models(id),
  product_category TEXT NOT NULL CHECK (product_category IN ('textil', 'sublimacion')),
  variant TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(variant)),
  canvas TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(canvas)),
  preview_url TEXT NOT NULL DEFAULT '',
  production TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(production)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_design_projects_owner_updated
  ON design_projects(owner_id, updated_at DESC);
