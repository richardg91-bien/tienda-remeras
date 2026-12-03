PRAGMA foreign_keys = ON;

-- Incrementing this version invalidates every access and refresh token issued
-- for the account without storing raw tokens or adding a per-session store.
ALTER TABLE users ADD COLUMN auth_version INTEGER NOT NULL DEFAULT 0 CHECK (auth_version >= 0);
