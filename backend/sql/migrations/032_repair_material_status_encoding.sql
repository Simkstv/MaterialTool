-- Repair 'Beschädigt' values written by 031 when the client connection was not
-- UTF-8 (stored as mojibake). A single such value makes the frontend reject the
-- whole material list, and ck_material_log_status rejects new 'Beschädigt' issues.
-- Safe to run repeatedly and a no-op for correctly imported data.
SET NAMES utf8mb4;

ALTER TABLE material_log_entries
    DROP CONSTRAINT IF EXISTS ck_material_log_status;

UPDATE material_log_entries
SET material_status = 'Beschädigt'
WHERE HEX(material_status) = '4265736368C383C2A464696774';

UPDATE materials
SET status = 'Beschädigt',
    revision = revision + 1
WHERE HEX(status) = '4265736368C383C2A464696774';

ALTER TABLE material_log_entries
    ADD CONSTRAINT ck_material_log_status CHECK (
        material_status IS NULL OR material_status IN ('Beschädigt', 'Defekt')
    );
