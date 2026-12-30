-- Every organization role may report damage. Adds the missing permission to the
-- Inventurhelfer and Leser templates and to the same roles in existing organizations.
INSERT IGNORE INTO role_template_permissions (template_id, permission_id, scope)
SELECT t.id, p.id, 'Organization'
FROM role_templates t
JOIN permissions p ON p.permission_key = 'Damage.create' AND p.scope = 'Organization'
WHERE t.scope = 'Organization' AND t.role_key IN ('Inventurhelfer', 'Leser');

INSERT IGNORE INTO role_permissions (role_id, permission_id, scope)
SELECT r.id, p.id, 'Organization'
FROM roles r
JOIN permissions p ON p.permission_key = 'Damage.create' AND p.scope = 'Organization'
WHERE r.role_key IN ('Inventurhelfer', 'Leser');
