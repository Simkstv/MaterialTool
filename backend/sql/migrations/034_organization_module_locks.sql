-- Separates the platform lock from the organization's own module choice.
-- disabled_modules stays the effective mask (locked | organization_disabled)
-- that every feature query already checks. Flags: see migration 005.
ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS locked_modules SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER disabled_modules,
  ADD COLUMN IF NOT EXISTS organization_disabled_modules SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER locked_modules;

-- Until now only platform admins could disable modules, so existing settings
-- become locks. The condition keeps later choices when this runs again.
UPDATE organizations
SET locked_modules = disabled_modules
WHERE disabled_modules <> 0 AND locked_modules = 0 AND organization_disabled_modules = 0;
