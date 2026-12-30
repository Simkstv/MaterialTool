-- Signup requests may ask for a new organization instead of joining one.
-- organization_id stays NULL until a platform admin approves the request.
ALTER TABLE account_requests
  MODIFY organization_id BIGINT UNSIGNED NULL,
  ADD COLUMN IF NOT EXISTS requested_organization_name VARCHAR(150) DEFAULT NULL AFTER organization_id;

ALTER TABLE account_requests
  DROP CONSTRAINT IF EXISTS ck_account_request_target;
ALTER TABLE account_requests
  ADD CONSTRAINT ck_account_request_target
    CHECK (organization_id IS NOT NULL OR requested_organization_name IS NOT NULL);
