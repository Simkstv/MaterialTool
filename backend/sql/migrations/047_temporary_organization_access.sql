-- Temporärer Zugriff: Mit laufender Freigabe (Migration 046) hat ein Tool-Admin in der fremden
-- Organisation die Rechte der Systemrolle OrganizationAdmin. Die Rechte entstehen bei jeder Abfrage
-- aus der Freigabe; organization_members und organization_member_roles bleiben unverändert.
-- Sichten anlegen und ersetzen darf nur ein Administratorkonto.
SET NAMES utf8mb4;

-- Laufende Freigaben von aktiven Tool-Admins für aktive Organisationen. Wer wirklich Mitglied ist,
-- fehlt hier: Dann zählen allein die eigenen Rollen.
CREATE OR REPLACE SQL SECURITY DEFINER VIEW active_organization_access AS
SELECT g.organization_id, g.user_id, g.id AS grant_id, g.expires_at
FROM organization_access_grants g
JOIN organizations o ON o.id = g.organization_id AND o.status = 'active'
JOIN users u ON u.id = g.user_id AND u.is_active = 1 AND u.deleted_at IS NULL
WHERE g.ended_at IS NULL AND g.expires_at > UTC_TIMESTAMP(6)
  AND EXISTS (
    SELECT 1 FROM user_platform_roles ur
    JOIN platform_roles pr ON pr.id = ur.role_id AND pr.role_key = 'PlatformAdmin' AND pr.is_system = 1
    WHERE ur.user_id = g.user_id)
  AND NOT EXISTS (
    SELECT 1 FROM organization_members m
    WHERE m.organization_id = g.organization_id AND m.user_id = g.user_id AND m.status = 'active');

-- Der erste Teil ist die bisherige Sicht aus materialtool.sql.
CREATE OR REPLACE SQL SECURITY DEFINER VIEW effective_organization_permissions AS
SELECT m.organization_id, m.user_id, p.permission_key
FROM organization_members m
JOIN organizations o ON o.id = m.organization_id AND o.status = 'active'
JOIN users u ON u.id = m.user_id AND u.is_active = 1
JOIN organization_member_roles mr ON mr.organization_id = m.organization_id AND mr.user_id = m.user_id
JOIN role_permissions rp ON rp.role_id = mr.role_id
JOIN permissions p ON p.id = rp.permission_id AND p.scope = 'Organization'
WHERE m.status = 'active'
UNION
SELECT a.organization_id, a.user_id, p.permission_key
FROM active_organization_access a
JOIN roles r ON r.organization_id = a.organization_id AND r.role_key = 'OrganizationAdmin' AND r.is_system = 1
JOIN role_permissions rp ON rp.role_id = r.id
JOIN permissions p ON p.id = rp.permission_id AND p.scope = 'Organization';
