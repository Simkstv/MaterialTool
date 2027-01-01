-- Everyone except Leser creates recipes. Cookbook.edit lets them correct their own
-- recipes (the backend allows that to the creator only) and maintain custom
-- ingredients and shopping lists. Organization admins already have both.
-- Safe to run again.
INSERT IGNORE INTO role_template_permissions (template_id, permission_id, scope)
SELECT t.id, p.id, 'Organization'
FROM role_templates t
JOIN permissions p ON p.permission_key IN ('Cookbook.create', 'Cookbook.edit') AND p.scope = 'Organization'
WHERE t.scope = 'Organization' AND t.role_key IN ('Materialwart', 'Mitglied');

INSERT IGNORE INTO role_permissions (role_id, permission_id, scope)
SELECT r.id, p.id, 'Organization'
FROM roles r
JOIN permissions p ON p.permission_key IN ('Cookbook.create', 'Cookbook.edit') AND p.scope = 'Organization'
WHERE r.role_key IN ('Materialwart', 'Mitglied');
