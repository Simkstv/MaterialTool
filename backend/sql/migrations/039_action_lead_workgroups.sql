SET NAMES utf8mb4;

-- Every action gets one fixed "AK Leitung" (kind = 'lead', protected). Safe to run again.
-- New actions get it from the backend; this migration covers existing ones, archived included.

-- 1) Promote an existing "AK Leitung" so it does not appear twice. The oldest one wins.
UPDATE action_workgroups w
JOIN (
  SELECT MIN(c.id) AS id
  FROM action_workgroups c
  WHERE c.archived_at IS NULL
    AND c.kind = 'custom'
    AND c.name IN ('AK Leitung', 'AK-Leitung')
    AND NOT EXISTS (
      SELECT 1 FROM action_workgroups l
      WHERE l.organization_id = c.organization_id AND l.action_id = c.action_id
        AND l.kind = 'lead' AND l.archived_at IS NULL
    )
  GROUP BY c.organization_id, c.action_id
) pick ON pick.id = w.id
SET w.kind = 'lead';

-- 2) Only one lead workgroup per action: later ones become regular workgroups.
UPDATE action_workgroups w
JOIN (
  SELECT organization_id, action_id, MIN(id) AS keep_id
  FROM action_workgroups
  WHERE kind = 'lead' AND archived_at IS NULL
  GROUP BY organization_id, action_id
) k ON k.organization_id = w.organization_id AND k.action_id = w.action_id
SET w.kind = 'custom', w.is_protected = 0, w.revision = w.revision + 1
WHERE w.kind = 'lead' AND w.archived_at IS NULL AND w.id <> k.keep_id;

-- 3) Create the missing ones.
INSERT INTO action_workgroups (organization_id, action_id, name, icon, kind, is_protected, position, revision)
SELECT a.organization_id, a.id, 'AK Leitung', 'shield', 'lead', 1, 0, 1
FROM actions a
WHERE NOT EXISTS (
  SELECT 1 FROM action_workgroups l
  WHERE l.organization_id = a.organization_id AND l.action_id = a.id
    AND l.kind = 'lead' AND l.archived_at IS NULL
);

-- 4) Add the creator where the lead workgroup has no active member and the creator is still
--    an active member. Without one it stays empty and administrators assign someone.
INSERT IGNORE INTO action_workgroup_members (organization_id, action_id, workgroup_id, user_id)
SELECT a.organization_id, a.id, w.id, a.created_by_user_id
FROM actions a
JOIN action_workgroups w ON w.organization_id = a.organization_id AND w.action_id = a.id
  AND w.kind = 'lead' AND w.archived_at IS NULL
JOIN organization_members m ON m.organization_id = a.organization_id
  AND m.user_id = a.created_by_user_id AND m.status = 'active'
JOIN users u ON u.id = a.created_by_user_id AND u.is_active = 1 AND u.deleted_at IS NULL
WHERE w.is_protected = 0
   OR NOT EXISTS (
     SELECT 1
     FROM action_workgroup_members wm
     JOIN organization_members om ON om.organization_id = wm.organization_id
       AND om.user_id = wm.user_id AND om.status = 'active'
     JOIN users ou ON ou.id = wm.user_id AND ou.is_active = 1 AND ou.deleted_at IS NULL
     WHERE wm.organization_id = w.organization_id AND wm.action_id = w.action_id AND wm.workgroup_id = w.id
   );

-- 5) Protect it. Runs last: step 4 uses is_protected = 0 to recognize promoted workgroups,
--    which also get the creator added.
UPDATE action_workgroups
SET is_protected = 1, revision = revision + 1
WHERE kind = 'lead' AND archived_at IS NULL AND is_protected = 0;
