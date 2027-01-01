SET NAMES utf8mb4;

-- Four standard roles per organization: Organisationsadmin / Stammesvorstand,
-- Materialwart, Leiter (so far "Mitglied") and Leser. Gruppenleitung, Küchenteam
-- and Inventurhelfer are removed. Custom roles stay. Safe to run again.
-- role_key 'Mitglied' stays: the backend assigns new members by this key.
-- 'K%chenteam' also matches keys imported with a wrong client charset.

START TRANSACTION;

-- 1) Nobody drops out: whoever holds a removed role is at least Leiter afterwards.
INSERT IGNORE INTO organization_member_roles (organization_id, user_id, role_id)
SELECT mr.organization_id, mr.user_id, leiter.id
FROM organization_member_roles mr
JOIN roles r ON r.id = mr.role_id AND r.organization_id = mr.organization_id
JOIN roles leiter ON leiter.organization_id = mr.organization_id AND leiter.role_key = 'Mitglied'
WHERE r.is_system = 0 AND (r.role_key IN ('Gruppenleitung', 'Inventurhelfer') OR r.role_key LIKE 'K%chenteam');

-- 2) The audit log of each organization shows who was affected.
INSERT INTO audit_logs (organization_id, actor_user_id, action, target_type, target_id, details)
SELECT mr.organization_id, NULL, 'Role.migrate', 'user', CAST(mr.user_id AS CHAR),
  JSON_OBJECT('removedRole', r.name, 'role', 'Leiter')
FROM organization_member_roles mr
JOIN roles r ON r.id = mr.role_id AND r.organization_id = mr.organization_id
WHERE r.is_system = 0 AND (r.role_key IN ('Gruppenleitung', 'Inventurhelfer') OR r.role_key LIKE 'K%chenteam')
  AND EXISTS (SELECT 1 FROM roles leiter
    WHERE leiter.organization_id = mr.organization_id AND leiter.role_key = 'Mitglied');

-- 3) Assignments and permissions of the removed roles go with them (ON DELETE CASCADE).
--    An organization without the target role keeps its roles.
DELETE r FROM roles r
JOIN roles leiter ON leiter.organization_id = r.organization_id AND leiter.role_key = 'Mitglied'
WHERE r.is_system = 0 AND (r.role_key IN ('Gruppenleitung', 'Inventurhelfer') OR r.role_key LIKE 'K%chenteam');

-- 4) New organizations start with the four roles only.
DELETE tp FROM role_template_permissions tp
JOIN role_templates t ON t.id = tp.template_id
WHERE t.scope = 'Organization' AND t.is_system = 0
  AND (t.role_key IN ('Gruppenleitung', 'Inventurhelfer') OR t.role_key LIKE 'K%chenteam');
DELETE FROM role_templates
WHERE scope = 'Organization' AND is_system = 0
  AND (role_key IN ('Gruppenleitung', 'Inventurhelfer') OR role_key LIKE 'K%chenteam');

-- 5) Display names. A custom role that already uses the new name makes room.
UPDATE roles SET name = 'Leiter (individuell)' WHERE role_key LIKE 'custom-%' AND name = 'Leiter';
UPDATE roles SET name = 'Leiter' WHERE role_key = 'Mitglied';
UPDATE roles SET name = 'Organisationsadmin / Stammesvorstand' WHERE role_key = 'OrganizationAdmin' AND is_system = 1;
UPDATE role_templates SET name = 'Leiter' WHERE role_key = 'Mitglied' AND scope = 'Organization';
UPDATE role_templates SET name = 'Organisationsadmin / Stammesvorstand'
WHERE role_key = 'OrganizationAdmin' AND scope = 'Organization';

COMMIT;
