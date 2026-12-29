-- Existing and new organizations retain all six modules by default.
-- Disabled flags: actions=1, cookbook=2, material=4, materialGroups=8,
-- scanner=16, damages=32. Never reuse a flag for another module.
ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS disabled_modules SMALLINT UNSIGNED NOT NULL DEFAULT 0;
