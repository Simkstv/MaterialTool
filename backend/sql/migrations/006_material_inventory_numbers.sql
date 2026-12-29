-- Stable numbers for existing and newly created materials. Apply before deployment.
-- NULL is permitted so the auto-increment id can be assigned before the number
-- is populated in the same transaction. The old application can still be rolled back.
ALTER TABLE materials
  ADD COLUMN IF NOT EXISTS inventory_number VARCHAR(64) NULL,
  ADD UNIQUE INDEX IF NOT EXISTS uq_material_inventory (organization_id, inventory_number);

UPDATE materials
SET inventory_number = CONCAT('VP-', organization_id, '-', id)
WHERE inventory_number IS NULL;
