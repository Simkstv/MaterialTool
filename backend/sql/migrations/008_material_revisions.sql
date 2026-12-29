-- Add an optimistic concurrency token to each material, including existing rows.
-- Apply before deploying the matching application version.
ALTER TABLE materials
  ADD COLUMN IF NOT EXISTS revision INT UNSIGNED NOT NULL DEFAULT 1;
