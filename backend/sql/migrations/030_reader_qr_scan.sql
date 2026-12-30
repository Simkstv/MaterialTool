-- Leser report damage through the scanner, which requires QRCode.scan.
-- Applies to the template and to the same role in existing organizations.
INSERT IGNORE INTO role_template_permissions (template_id, permission_id, scope)
SELECT t.id, p.id, 'Organization'
FROM role_templates t
JOIN permissions p ON p.permission_key = 'QRCode.scan' AND p.scope = 'Organization'
WHERE t.scope = 'Organization' AND t.role_key = 'Leser';

INSERT IGNORE INTO role_permissions (role_id, permission_id, scope)
SELECT r.id, p.id, 'Organization'
FROM roles r
JOIN permissions p ON p.permission_key = 'QRCode.scan' AND p.scope = 'Organization'
WHERE r.role_key = 'Leser';
