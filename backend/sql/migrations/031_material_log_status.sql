-- Store issue severity ('Beschädigt' vs 'Defekt') on material_log_entries so
-- creating, updating, resolving, or deleting an issue accurately synchronizes
-- materials.status (and therefore material group summaries & badges).
ALTER TABLE material_log_entries
    ADD COLUMN material_status VARCHAR(50) DEFAULT NULL AFTER entry_type,
    ADD CONSTRAINT ck_material_log_status CHECK (
        material_status IS NULL OR material_status IN ('Beschädigt', 'Defekt')
    );

-- Backfill existing issue entries without explicit severity as 'Beschädigt'.
UPDATE material_log_entries
SET material_status = 'Beschädigt'
WHERE entry_type = 'issue'
  AND material_status IS NULL;

-- Backfill active materials that are still marked 'Im Lager' despite having
-- at least one open (unresolved, non-archived) issue in their logbook.
UPDATE materials m
SET m.status = 'Beschädigt',
    m.revision = m.revision + 1
WHERE m.archived_at IS NULL
  AND m.status = 'Im Lager'
  AND EXISTS (
      SELECT 1
      FROM material_log_entries l
      WHERE l.organization_id = m.organization_id
        AND l.material_id = m.id
        AND l.entry_type = 'issue'
        AND l.is_resolved = FALSE
        AND l.archived_at IS NULL
  );
