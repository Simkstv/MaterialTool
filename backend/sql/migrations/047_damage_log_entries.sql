-- Link scanner damages and returns to their material logbook entry, so an issue
-- reported in the scanner shows up in the logbook and can be resolved there.
-- 046 is reserved for the planned security migration.
SET NAMES utf8mb4;

ALTER TABLE material_log_entries
  ADD COLUMN IF NOT EXISTS damage_report_id BIGINT UNSIGNED DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS material_return_id BIGINT UNSIGNED DEFAULT NULL,
  ADD UNIQUE KEY IF NOT EXISTS uq_material_log_damage (organization_id, damage_report_id),
  ADD KEY IF NOT EXISTS idx_material_log_return (organization_id, material_return_id);

-- Backfill logbook entries for damages that are still open.
INSERT INTO material_log_entries
  (organization_id, material_id, author_user_id, action_id, damage_report_id, material_return_id,
   entry_type, material_status, body, is_pinned, created_at)
SELECT d.organization_id, d.material_id, d.reported_by_user_id, d.action_id, d.id, d.return_id,
       'issue',
       IF(d.material_status IN ('Beschädigt', 'Defekt'), d.material_status, NULL),
       LEFT(IF(d.material_status IN ('Beschädigt', 'Defekt') AND TRIM(d.description) <> '',
               d.description,
               CONCAT_WS(' · ', d.material_status, NULLIF(TRIM(d.description), ''))), 2000),
       TRUE, d.created_at
FROM damage_reports d
WHERE d.archived_at IS NULL
  AND d.repair_status <> 'resolved'
  AND NOT EXISTS (
    SELECT 1 FROM material_log_entries l
    WHERE l.organization_id = d.organization_id AND l.damage_report_id = d.id
  )
ORDER BY d.id;

-- The logbook shows one photo per entry: take the first one of the damage report.
INSERT INTO material_log_photos
  (organization_id, log_entry_id, uploaded_by_user_id, file_name, content_type, byte_size, sha256_hex, content)
SELECT p.organization_id, l.id, p.uploaded_by_user_id, p.file_name, p.content_type, p.size_bytes,
       SHA2(p.content, 256), p.content
FROM material_log_entries l
JOIN damage_report_photos p
  ON p.organization_id = l.organization_id
 AND p.id = (
   SELECT MIN(f.id) FROM damage_report_photos f
   WHERE f.organization_id = l.organization_id
     AND f.damage_report_id = l.damage_report_id
     AND f.archived_at IS NULL
 )
WHERE l.archived_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM material_log_photos x WHERE x.log_entry_id = l.id);
