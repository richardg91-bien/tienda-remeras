-- Catalog state is separate from physical-dimension verification and production enablement.
ALTER TABLE product_models ADD COLUMN catalog_status TEXT NOT NULL DEFAULT 'draft'
  CHECK (catalog_status IN ('draft', 'verified', 'production_enabled'));
ALTER TABLE product_models ADD COLUMN dimension_evidence TEXT NOT NULL DEFAULT '{}'
  CHECK (json_valid(dimension_evidence));
ALTER TABLE product_models ADD COLUMN dimensions_verified_at TEXT;
ALTER TABLE product_models ADD COLUMN dimensions_verified_by TEXT REFERENCES users(id);
ALTER TABLE product_models ADD COLUMN production_enabled_at TEXT;
ALTER TABLE product_models ADD COLUMN production_enabled_by TEXT REFERENCES users(id);

-- Existing rows have no verification evidence in the old schema. Preserve their
-- metadata but fail closed: they become drafts until their dimensions are reviewed.
UPDATE product_models SET active = 0, catalog_status = 'draft';

CREATE TRIGGER product_models_state_insert
BEFORE INSERT ON product_models
WHEN NOT (
  (NEW.catalog_status = 'draft' AND NEW.active = 0
    AND json_array_length(NEW.print_surfaces) = 0
    AND NEW.dimension_evidence = '{}'
    AND NEW.dimensions_verified_at IS NULL AND NEW.dimensions_verified_by IS NULL
    AND NEW.production_enabled_at IS NULL AND NEW.production_enabled_by IS NULL)
  OR
  (NEW.catalog_status = 'verified' AND NEW.active = 0
    AND NEW.dimension_evidence <> '{}'
    AND NEW.dimensions_verified_at IS NOT NULL AND NEW.dimensions_verified_by IS NOT NULL
    AND NEW.production_enabled_at IS NULL AND NEW.production_enabled_by IS NULL
    AND json_array_length(NEW.print_surfaces) > 0
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.print_surfaces) AS surface
      WHERE json_extract(surface.value, '$.physicalDimensionsVerified') IS NOT 1
        OR COALESCE(CAST(json_extract(surface.value, '$.widthMm') AS REAL), CAST(json_extract(surface.value, '$.diameterMm') AS REAL), 0) <= 0
        OR COALESCE(CAST(json_extract(surface.value, '$.heightMm') AS REAL), CAST(json_extract(surface.value, '$.diameterMm') AS REAL), 0) <= 0
    ))
  OR
  (NEW.catalog_status = 'production_enabled' AND NEW.active = 1
    AND NEW.dimension_evidence <> '{}'
    AND NEW.dimensions_verified_at IS NOT NULL AND NEW.dimensions_verified_by IS NOT NULL
    AND NEW.production_enabled_at IS NOT NULL AND NEW.production_enabled_by IS NOT NULL
    AND json_array_length(NEW.print_surfaces) > 0
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.print_surfaces) AS surface
      WHERE json_extract(surface.value, '$.physicalDimensionsVerified') IS NOT 1
        OR COALESCE(CAST(json_extract(surface.value, '$.widthMm') AS REAL), CAST(json_extract(surface.value, '$.diameterMm') AS REAL), 0) <= 0
        OR COALESCE(CAST(json_extract(surface.value, '$.heightMm') AS REAL), CAST(json_extract(surface.value, '$.diameterMm') AS REAL), 0) <= 0
    ))
)
BEGIN
  SELECT RAISE(ABORT, 'invalid_product_model_catalog_state');
END;

CREATE TRIGGER product_models_state_update
BEFORE UPDATE OF active, catalog_status, print_surfaces, dimension_evidence,
  dimensions_verified_at, dimensions_verified_by, production_enabled_at, production_enabled_by
ON product_models
WHEN NOT (
  (NEW.catalog_status = 'draft' AND NEW.active = 0
    AND json_array_length(NEW.print_surfaces) = 0
    AND NEW.dimension_evidence = '{}'
    AND NEW.dimensions_verified_at IS NULL AND NEW.dimensions_verified_by IS NULL
    AND NEW.production_enabled_at IS NULL AND NEW.production_enabled_by IS NULL)
  OR
  (NEW.catalog_status = 'verified' AND NEW.active = 0
    AND NEW.dimension_evidence <> '{}'
    AND NEW.dimensions_verified_at IS NOT NULL AND NEW.dimensions_verified_by IS NOT NULL
    AND NEW.production_enabled_at IS NULL AND NEW.production_enabled_by IS NULL
    AND json_array_length(NEW.print_surfaces) > 0
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.print_surfaces) AS surface
      WHERE json_extract(surface.value, '$.physicalDimensionsVerified') IS NOT 1
        OR COALESCE(CAST(json_extract(surface.value, '$.widthMm') AS REAL), CAST(json_extract(surface.value, '$.diameterMm') AS REAL), 0) <= 0
        OR COALESCE(CAST(json_extract(surface.value, '$.heightMm') AS REAL), CAST(json_extract(surface.value, '$.diameterMm') AS REAL), 0) <= 0
    ))
  OR
  (NEW.catalog_status = 'production_enabled' AND NEW.active = 1
    AND NEW.dimension_evidence <> '{}'
    AND NEW.dimensions_verified_at IS NOT NULL AND NEW.dimensions_verified_by IS NOT NULL
    AND NEW.production_enabled_at IS NOT NULL AND NEW.production_enabled_by IS NOT NULL
    AND json_array_length(NEW.print_surfaces) > 0
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.print_surfaces) AS surface
      WHERE json_extract(surface.value, '$.physicalDimensionsVerified') IS NOT 1
        OR COALESCE(CAST(json_extract(surface.value, '$.widthMm') AS REAL), CAST(json_extract(surface.value, '$.diameterMm') AS REAL), 0) <= 0
        OR COALESCE(CAST(json_extract(surface.value, '$.heightMm') AS REAL), CAST(json_extract(surface.value, '$.diameterMm') AS REAL), 0) <= 0
    ))
)
BEGIN
  SELECT RAISE(ABORT, 'invalid_product_model_catalog_state');
END;

-- Seed only known identities. No historical dimensions or print zones are copied.
INSERT OR IGNORE INTO product_models
  (id, category, name, variant_schema, print_surfaces, production_template,
   active, created_at, updated_at, catalog_status)
VALUES
  ('tee-classic', 'textil', 'Remera clásica', '{}', '[]', '{}', 0, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'draft'),
  ('mug-standard', 'sublimacion', 'Taza estándar', '{}', '[]', '{}', 0, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'draft'),
  ('plate-standard', 'sublimacion', 'Plato estándar', '{}', '[]', '{}', 0, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'draft'),
  ('bottle-standard', 'sublimacion', 'Botella estándar', '{}', '[]', '{}', 0, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'draft'),
  ('glass-standard', 'sublimacion', 'Vaso estándar', '{}', '[]', '{}', 0, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'draft'),
  ('cooler-standard', 'sublimacion', 'Cooler estándar', '{}', '[]', '{}', 0, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'draft');
