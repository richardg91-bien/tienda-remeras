PRAGMA foreign_keys = ON;

ALTER TABLE users ADD COLUMN preferences TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(preferences));

CREATE TABLE IF NOT EXISTS store_products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  product_ref TEXT NOT NULL DEFAULT 'tee-classic',
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  sizes TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(sizes)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO store_products (id, name, product_ref, price_cents, sizes, active, updated_at) VALUES
  ('1', 'Neural Web Tee', 'tee-classic', 1200000, '["XS","S","M","L","XL","XXL"]', 1, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('2', 'Void Minimal Tee', 'tee-classic', 1000000, '["XS","S","M","L","XL"]', 1, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('3', 'Glitch Override', 'tee-classic', 1400000, '["S","M","L","XL"]', 1, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('4', 'Genesis Drop 01', 'tee-classic', 1600000, '["XS","S","M","L","XL","XXL"]', 1, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('5', 'Neon Signal Tee', 'tee-classic', 1350000, '["S","M","L","XL"]', 1, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('6', 'Mono Zero', 'tee-classic', 950000, '["XS","S","M","L","XL","XXL"]', 1, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('7', 'Genesis Drop 02', 'tee-classic', 1750000, '["S","M","L","XL","XXL"]', 1, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('8', 'Circuit Crop', 'tee-classic', 1100000, '["XS","S","M","L"]', 1, strftime('%Y-%m-%dT%H:%M:%fZ','now'));

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  guest_email TEXT NOT NULL DEFAULT '',
  items TEXT NOT NULL CHECK (json_valid(items)),
  subtotal_cents INTEGER NOT NULL CHECK (subtotal_cents >= 0),
  shipping_cents INTEGER NOT NULL CHECK (shipping_cents >= 0),
  total_cents INTEGER NOT NULL CHECK (total_cents = subtotal_cents + shipping_cents),
  shipping_address TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(shipping_address)),
  payment_method TEXT NOT NULL DEFAULT 'simulation' CHECK (payment_method IN ('simulation','mercadopago','whatsapp','transfer')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','processing','shipped','delivered','cancelled','refunded')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_user_created ON orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders(status, created_at DESC);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  provider TEXT NOT NULL DEFAULT 'simulation' CHECK (provider = 'simulation'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  currency TEXT NOT NULL DEFAULT 'ARS' CHECK (currency = 'ARS'),
  checkout_token_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payments_owner_created ON payments(owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS order_status_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  from_status TEXT,
  to_status TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_order_status_events_order ON order_status_events(order_id, created_at);

CREATE TABLE IF NOT EXISTS payment_status_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_id TEXT NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  from_status TEXT,
  to_status TEXT NOT NULL CHECK (to_status IN ('pending','approved','rejected','cancelled')),
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payment_status_events_payment ON payment_status_events(payment_id, created_at);
