-- Run once on the current materialtool database before deploying the new backend.
-- Existing rows are preserved. Existing cookies will require a new login.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS deleted_at DATETIME(6) NULL,
  ADD COLUMN IF NOT EXISTS session_version BIGINT UNSIGNED NOT NULL DEFAULT 0;
