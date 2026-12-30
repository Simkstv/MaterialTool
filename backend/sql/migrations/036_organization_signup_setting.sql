-- Separate switch for requesting new organizations.
-- NULL marks the not yet initialized row: it takes over the current shared switch once.
ALTER TABLE platform_settings
  ADD COLUMN IF NOT EXISTS organization_signup_enabled TINYINT(1) NULL AFTER signup_enabled;

UPDATE platform_settings
SET organization_signup_enabled = signup_enabled
WHERE organization_signup_enabled IS NULL;

ALTER TABLE platform_settings
  MODIFY organization_signup_enabled TINYINT(1) NOT NULL DEFAULT 1;
ALTER TABLE platform_settings
  DROP CONSTRAINT IF EXISTS ck_platform_settings_organization_signup;
ALTER TABLE platform_settings
  ADD CONSTRAINT ck_platform_settings_organization_signup CHECK (organization_signup_enabled IN (0, 1));
