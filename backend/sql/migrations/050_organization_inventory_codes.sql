-- Existing inventory numbers remain unchanged. The organization row serializes all allocations.
ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS inventory_code VARCHAR(6) CHARACTER SET ascii COLLATE ascii_general_ci NULL,
  ADD COLUMN IF NOT EXISTS inventory_sequence BIGINT UNSIGNED NOT NULL DEFAULT 0,
  ADD UNIQUE INDEX IF NOT EXISTS uq_organization_inventory_code (inventory_code);
