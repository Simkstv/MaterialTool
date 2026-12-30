-- Migrate active physical material containers (materials.is_container = TRUE)
-- into logical material groups (material_groups + material_group_items),
-- detach child materials (parent_id = NULL), and archive the old container rows.
--
-- Prerequisite: Apply 007_material_groups.sql before running this migration.
-- Idempotency: Migrated container rows are archived at the end of the transaction,
-- so running this script again is a safe no-op.

START TRANSACTION;

DROP TEMPORARY TABLE IF EXISTS tmp_migrated_containers;
CREATE TEMPORARY TABLE tmp_migrated_containers (
    organization_id BIGINT UNSIGNED NOT NULL,
    container_id INT UNSIGNED NOT NULL,
    target_name VARCHAR(150) NOT NULL,
    group_id INT UNSIGNED DEFAULT NULL,
    PRIMARY KEY (organization_id, container_id)
) ENGINE=InnoDB;

-- 1. Capture all currently active container materials.
--    If multiple active containers share the same name inside one organization,
--    disambiguate subsequent ones with (#<id>) so each container keeps its own items.
INSERT INTO tmp_migrated_containers (organization_id, container_id, target_name)
SELECT
    ranked.organization_id,
    ranked.container_id,
    CASE
        WHEN ranked.name_rank = 1 THEN ranked.name
        ELSE LEFT(CONCAT(LEFT(ranked.name, 134), ' (#', ranked.container_id, ')'), 150)
    END
FROM (
    SELECT
        m.organization_id,
        m.id AS container_id,
        m.name,
        ROW_NUMBER() OVER (
            PARTITION BY m.organization_id, m.name
            ORDER BY m.id
        ) AS name_rank
    FROM materials m
    WHERE m.is_container = TRUE
      AND m.archived_at IS NULL
) ranked;

-- 2. Create one material_group per active container if an active group
--    with the target name does not already exist in the same organization.
INSERT INTO material_groups (
    organization_id,
    name,
    category,
    notes,
    is_locked,
    lock_reason
)
SELECT
    tc.organization_id,
    tc.target_name,
    CASE
        WHEN m.category IN ('zelt', 'kueche', 'tools', 'hygiene', 'sonstiges')
            THEN m.category
        ELSE 'sonstiges'
    END,
    COALESCE(m.description, ''),
    FALSE,
    NULL
FROM tmp_migrated_containers tc
JOIN materials m
  ON m.organization_id = tc.organization_id
 AND m.id = tc.container_id
WHERE NOT EXISTS (
    SELECT 1
    FROM material_groups g
    WHERE g.organization_id = tc.organization_id
      AND g.name = tc.target_name
      AND g.archived_at IS NULL
);

-- 3. Map each container to its matching active material_group.
UPDATE tmp_migrated_containers tc
JOIN (
    SELECT organization_id, name, MIN(id) AS group_id
    FROM material_groups
    WHERE archived_at IS NULL
    GROUP BY organization_id, name
) g
  ON g.organization_id = tc.organization_id
 AND g.name = tc.target_name
SET tc.group_id = g.group_id;

-- 4. Link active single-material children of each container into material_group_items.
--    Because material_group_items has CHECK (amount > 0), zero-stock items use amount = 1.
INSERT IGNORE INTO material_group_items (
    organization_id,
    group_id,
    material_id,
    amount,
    position
)
SELECT
    ranked.organization_id,
    ranked.group_id,
    ranked.material_id,
    ranked.amount,
    COALESCE(existing.max_pos + 1, 0) + ranked.rn - 1 AS position
FROM (
    SELECT
        tc.organization_id,
        tc.group_id,
        child.id AS material_id,
        GREATEST(child.quantity, 1) AS amount,
        ROW_NUMBER() OVER (
            PARTITION BY tc.organization_id, tc.group_id
            ORDER BY child.name, child.id
        ) AS rn
    FROM tmp_migrated_containers tc
    JOIN materials child
      ON child.organization_id = tc.organization_id
     AND child.parent_id = tc.container_id
     AND child.is_container = FALSE
     AND child.archived_at IS NULL
    WHERE tc.group_id IS NOT NULL
      AND NOT EXISTS (
          SELECT 1
          FROM material_group_items i
          WHERE i.organization_id = tc.organization_id
            AND i.group_id = tc.group_id
            AND i.material_id = child.id
      )
) ranked
LEFT JOIN (
    SELECT organization_id, group_id, MAX(position) AS max_pos
    FROM material_group_items
    GROUP BY organization_id, group_id
) existing
  ON existing.organization_id = ranked.organization_id
 AND existing.group_id = ranked.group_id;

-- 5. Detach all materials that pointed to one of the migrated containers
--    so no active item retains a parent_id referencing an archived container.
UPDATE materials child
JOIN tmp_migrated_containers tc
  ON tc.organization_id = child.organization_id
 AND tc.container_id = child.parent_id
SET child.parent_id = NULL,
    child.revision = child.revision + 1
WHERE child.parent_id IS NOT NULL;

-- 6. Archive all migrated container rows in materials.
UPDATE materials m
JOIN tmp_migrated_containers tc
  ON tc.organization_id = m.organization_id
 AND tc.container_id = m.id
SET m.archived_at = UTC_TIMESTAMP(6),
    m.revision = m.revision + 1
WHERE m.archived_at IS NULL;

DROP TEMPORARY TABLE IF EXISTS tmp_migrated_containers;

COMMIT;
