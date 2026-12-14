-- VatiPlani: RBAC / Multi-Tenant, MariaDB 10.6+ / 11.x
-- Fresh schema only. No DROP statements. Do not execute over an existing auth schema.
-- Select a NEW empty database in phpMyAdmin before importing.
-- Users table is a proposed identity mapping; adapt to existing ASP.NET Identity/EF migrations.
-- UTC timestamps: connection/session should use UTC.
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
SET time_zone = '+00:00';


CREATE TABLE users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  firstname VARCHAR(100) NOT NULL,
  lastname VARCHAR(100) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  avatar_key VARCHAR(100) NULL,
  auth_subject VARCHAR(191) NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  email_verified_at DATETIME(6) NULL,
  last_login_at DATETIME(6) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

CREATE TABLE organizations (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(100) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  description TEXT NULL,
  logo_key VARCHAR(255) NULL,
  status ENUM('active', 'suspended', 'archived') NOT NULL DEFAULT 'active',
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

CREATE TABLE organization_members (
  organization_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  status ENUM('active','invited','suspended') NOT NULL DEFAULT 'invited',
  joined_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (organization_id,user_id),
  FOREIGN KEY (organization_id) REFERENCES organizations(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

CREATE TABLE permissions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  permission_key VARCHAR(150) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  permission_root VARCHAR(60) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  description VARCHAR(500) NOT NULL,
  scope ENUM('Organization','Platform') NOT NULL,
  UNIQUE (id,scope)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

CREATE TABLE role_templates (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  role_key VARCHAR(100) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  color CHAR(7) NOT NULL,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  scope ENUM('Organization','Platform') NOT NULL,
  UNIQUE (id,scope)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

CREATE TABLE role_template_permissions (
  template_id INT UNSIGNED NOT NULL,
  permission_id INT UNSIGNED NOT NULL,
  scope ENUM('Organization','Platform') NOT NULL,
  PRIMARY KEY (template_id,permission_id),
  FOREIGN KEY (template_id,scope) REFERENCES role_templates(id,scope),
  FOREIGN KEY (permission_id,scope) REFERENCES permissions(id,scope)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

CREATE TABLE roles (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  organization_id BIGINT UNSIGNED NOT NULL,
  role_key VARCHAR(100) NOT NULL,
  name VARCHAR(100) NOT NULL,
  color CHAR(7) NOT NULL DEFAULT '#64748b',
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (organization_id,role_key),
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id) REFERENCES organizations(id)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

CREATE TABLE role_permissions (
  role_id BIGINT UNSIGNED NOT NULL,
  permission_id INT UNSIGNED NOT NULL,
  scope ENUM('Organization','Platform') NOT NULL DEFAULT 'Organization',
  CHECK (scope = 'Organization'),
  PRIMARY KEY (role_id,permission_id),
  FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  FOREIGN KEY (permission_id,scope) REFERENCES permissions(id,scope)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

CREATE TABLE organization_member_roles (
  organization_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  role_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (organization_id,user_id,role_id),
  FOREIGN KEY (organization_id,user_id) REFERENCES organization_members(organization_id,user_id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id,role_id) REFERENCES roles(organization_id,id) ON DELETE CASCADE
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

CREATE TABLE platform_roles (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  role_key VARCHAR(100) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  color CHAR(7) NOT NULL DEFAULT '#9333ea',
  is_system BOOLEAN NOT NULL DEFAULT FALSE
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

CREATE TABLE platform_role_permissions (
  role_id BIGINT UNSIGNED NOT NULL,
  permission_id INT UNSIGNED NOT NULL,
  scope ENUM('Organization','Platform') NOT NULL DEFAULT 'Platform',
  CHECK (scope = 'Platform'),
  PRIMARY KEY (role_id,permission_id),
  FOREIGN KEY (role_id) REFERENCES platform_roles(id) ON DELETE CASCADE,
  FOREIGN KEY (permission_id,scope) REFERENCES permissions(id,scope)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

CREATE TABLE user_platform_roles (
  user_id BIGINT UNSIGNED NOT NULL,
  role_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (user_id,role_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (role_id) REFERENCES platform_roles(id) ON DELETE CASCADE
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

CREATE TABLE audit_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  organization_id BIGINT UNSIGNED NULL,
  actor_user_id BIGINT UNSIGNED NULL,
  action VARCHAR(150) NOT NULL,
  target_type VARCHAR(100) NULL,
  target_id VARCHAR(100) NULL,
  details JSON NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  INDEX (organization_id,created_at),
  FOREIGN KEY (organization_id) REFERENCES organizations(id),
  FOREIGN KEY (actor_user_id) REFERENCES users(id)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;


CREATE TEMPORARY TABLE seed_grants (
    role_key VARCHAR(100) NOT NULL,
    permission_key VARCHAR(150)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    PRIMARY KEY (role_key, permission_key)
)
ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

-- Explicit permissions only; .all entries are catalog keys, not seeded grants.
START TRANSACTION;
INSERT INTO permissions (permission_key,permission_root,description,scope) VALUES
('Material.all', 'Material', 'Alle Berechtigungen für Material', 'Organization'),
('Material.view', 'Material', 'Kann Material ansehen', 'Organization'),
('Material.edit', 'Material', 'Kann Material bearbeiten', 'Organization'),
('Material.delete', 'Material', 'Kann Material löschen', 'Organization'),
('Material.create', 'Material', 'Kann Material anlegen', 'Organization'),
('Material.copy', 'Material', 'Kann Material duplizieren', 'Organization'),
('Material.export', 'Material', 'Kann Materialdaten exportieren', 'Organization'),
('Material.import', 'Material', 'Kann Materialdaten importieren', 'Organization'),
('Material.archive', 'Material', 'Kann Material archivieren', 'Organization'),
('Material.restore', 'Material', 'Kann archiviertes Material wiederherstellen', 'Organization'),
('Material.history', 'Material', 'Kann den Materialverlauf einsehen', 'Organization'),
('Material.stock', 'Material', 'Kann Materialbestände verändern', 'Organization'),
('Damage.all', 'Damage', 'Alle Berechtigungen für Schadensmeldungen', 'Organization'),
('Damage.create', 'Damage', 'Kann Schadensmeldungen erstellen', 'Organization'),
('Damage.delete', 'Damage', 'Kann alle Schadensmeldungen löschen', 'Organization'),
('Damage.view', 'Damage', 'Kann Schadensmeldungen ansehen', 'Organization'),
('Damage.edit', 'Damage', 'Kann alle Schadensmeldungen bearbeiten', 'Organization'),
('Damage.assign', 'Damage', 'Kann Schadensmeldungen Personen zuweisen', 'Organization'),
('Damage.resolve', 'Damage', 'Kann Schadensmeldungen als behoben markieren', 'Organization'),
('Damage.reopen', 'Damage', 'Kann abgeschlossene Schadensmeldungen erneut öffnen', 'Organization'),
('Damage.edit.own', 'Damage', 'Kann eigene Schadensmeldungen bearbeiten', 'Organization'),
('Damage.delete.own', 'Damage', 'Kann eigene Schadensmeldungen löschen', 'Organization'),
('User.all', 'User', 'Alle Berechtigungen für die Benutzerverwaltung', 'Organization'),
('User.create', 'User', 'Kann Benutzer erstellen', 'Organization'),
('User.delete', 'User', 'Kann Benutzer löschen', 'Organization'),
('User.edit', 'User', 'Kann Benutzerdaten bearbeiten (ohne Rollen und Sicherheitsfunktionen)', 'Organization'),
('User.view', 'User', 'Kann Benutzer ansehen', 'Organization'),
('User.assignRole', 'User', 'Kann Benutzerrollen zuweisen und entziehen', 'Organization'),
('User.resetPassword', 'User', 'Kann Passwortzurücksetzungen veranlassen', 'Organization'),
('User.reset2FA', 'User', 'Kann Zwei-Faktor-Authentifizierung zurücksetzen', 'Organization'),
('User.lock', 'User', 'Kann Benutzerkonten sperren', 'Organization'),
('User.unlock', 'User', 'Kann Benutzerkonten entsperren', 'Organization'),
('User.revokeSessions', 'User', 'Kann aktive Benutzersitzungen beenden', 'Organization'),
('MasterData.all', 'MasterData', 'Alle Berechtigungen für Stammdaten', 'Organization'),
('MasterData.create', 'MasterData', 'Kann Stammdaten erstellen', 'Organization'),
('MasterData.delete', 'MasterData', 'Kann Stammdaten löschen', 'Organization'),
('MasterData.view', 'MasterData', 'Kann Stammdaten ansehen', 'Organization'),
('MasterData.edit', 'MasterData', 'Kann Stammdaten bearbeiten', 'Organization'),
('Cookbook.all', 'Cookbook', 'Alle Berechtigungen für das Kochbuch', 'Organization'),
('Cookbook.create', 'Cookbook', 'Kann Rezepte erstellen', 'Organization'),
('Cookbook.delete', 'Cookbook', 'Kann Rezepte löschen', 'Organization'),
('Cookbook.view', 'Cookbook', 'Kann Rezepte ansehen', 'Organization'),
('Cookbook.edit', 'Cookbook', 'Kann Rezepte bearbeiten', 'Organization'),
('Cookbook.copy', 'Cookbook', 'Kann Rezepte kopieren', 'Organization'),
('Cookbook.export', 'Cookbook', 'Kann Rezepte exportieren', 'Organization'),
('Cookbook.print', 'Cookbook', 'Kann Rezepte drucken', 'Organization'),
('Cookbook.import', 'Cookbook', 'Kann Rezepte importieren', 'Organization'),
('Inventory.all', 'Inventory', 'Alle Berechtigungen für Inventuren', 'Organization'),
('Inventory.create', 'Inventory', 'Kann Inventuren erstellen', 'Organization'),
('Inventory.delete', 'Inventory', 'Kann Inventuren löschen', 'Organization'),
('Inventory.edit', 'Inventory', 'Kann Inventuren bearbeiten', 'Organization'),
('Inventory.view', 'Inventory', 'Kann Inventuren ansehen', 'Organization'),
('Inventory.start', 'Inventory', 'Kann Inventuren starten', 'Organization'),
('Inventory.scan', 'Inventory', 'Kann Material während einer Inventur erfassen', 'Organization'),
('Inventory.complete', 'Inventory', 'Kann Inventuren abschließen', 'Organization'),
('Inventory.reopen', 'Inventory', 'Kann abgeschlossene Inventuren erneut öffnen', 'Organization'),
('Inventory.export', 'Inventory', 'Kann Inventurergebnisse exportieren', 'Organization'),
('QRCode.all', 'QRCode', 'Alle Berechtigungen für QR-Codes', 'Organization'),
('QRCode.create', 'QRCode', 'Kann QR-Codes erstellen', 'Organization'),
('QRCode.delete', 'QRCode', 'Kann QR-Codes löschen', 'Organization'),
('QRCode.view', 'QRCode', 'Kann QR-Codes ansehen', 'Organization'),
('QRCode.edit', 'QRCode', 'Kann QR-Codes bearbeiten', 'Organization'),
('QRCode.scan', 'QRCode', 'Kann QR-Codes scannen', 'Organization'),
('QRCode.print', 'QRCode', 'Kann QR-Codes drucken', 'Organization'),
('QRCode.export', 'QRCode', 'Kann QR-Codes herunterladen', 'Organization'),
('QRCode.assign', 'QRCode', 'Kann QR-Codes Material zuweisen', 'Organization'),
('Role.all', 'Role', 'Alle Berechtigungen für die Rollenverwaltung', 'Organization'),
('Role.create', 'Role', 'Kann Rollen erstellen', 'Organization'),
('Role.delete', 'Role', 'Kann Rollen löschen', 'Organization'),
('Role.view', 'Role', 'Kann Rollen ansehen', 'Organization'),
('Role.edit', 'Role', 'Kann Rollenname und Rollenfarbe bearbeiten', 'Organization'),
('Role.assignPermissions', 'Role', 'Kann Rollen Berechtigungen zuweisen und entziehen', 'Organization'),
('Role.copy', 'Role', 'Kann Rollen duplizieren', 'Organization'),
('Task.all', 'Task', 'Alle Berechtigungen für Aufgaben', 'Organization'),
('Task.create', 'Task', 'Kann Aufgaben erstellen', 'Organization'),
('Task.delete', 'Task', 'Kann Aufgaben löschen', 'Organization'),
('Task.view', 'Task', 'Kann alle Aufgaben ansehen', 'Organization'),
('Task.edit', 'Task', 'Kann Aufgaben bearbeiten', 'Organization'),
('Task.assign', 'Task', 'Kann Aufgaben Personen zuweisen', 'Organization'),
('Task.complete', 'Task', 'Kann alle Aufgaben abschließen', 'Organization'),
('Task.reopen', 'Task', 'Kann abgeschlossene Aufgaben erneut öffnen', 'Organization'),
('Task.view.own', 'Task', 'Kann eigene oder zugewiesene Aufgaben ansehen', 'Organization'),
('Task.complete.own', 'Task', 'Kann zugewiesene Aufgaben abschließen', 'Organization'),
('Settings.all', 'Settings', 'Alle Berechtigungen für Systemeinstellungen', 'Organization'),
('Settings.view', 'Settings', 'Kann Systemeinstellungen ansehen', 'Organization'),
('Settings.edit', 'Settings', 'Kann Systemeinstellungen bearbeiten', 'Organization'),
('AuditLog.all', 'AuditLog', 'Alle Berechtigungen für das Änderungsprotokoll', 'Organization'),
('AuditLog.view', 'AuditLog', 'Kann das Änderungsprotokoll ansehen', 'Organization'),
('AuditLog.export', 'AuditLog', 'Kann das Änderungsprotokoll exportieren', 'Organization'),
('Dashboard.view', 'Dashboard', 'Kann das Dashboard ansehen', 'Organization'),
('Organization.all', 'Organization', 'Alle globalen Organisationsberechtigungen', 'Platform'),
('Organization.create', 'Organization', 'Kann Organisationen erstellen', 'Platform'),
('Organization.view', 'Organization', 'Kann Organisationen einsehen', 'Platform'),
('Organization.edit', 'Organization', 'Kann Organisationen bearbeiten', 'Platform'),
('Organization.delete', 'Organization', 'Kann Organisationen löschen', 'Platform'),
('Organization.suspend', 'Organization', 'Kann Organisationen sperren', 'Platform'),
('Organization.restore', 'Organization', 'Kann Organisationen reaktivieren', 'Platform'),
('Organization.access', 'Organization', 'Kann in Organisationsbereiche wechseln; fachliche Rechte separat prüfen', 'Platform'),
('Organization.assignAdmin', 'Organization', 'Kann Organisationsadministratoren zuweisen und entziehen', 'Platform'),
('Platform.all', 'Platform', 'Alle globalen Plattformberechtigungen', 'Platform'),
('Platform.settings.view', 'Platform', 'Kann globale Einstellungen einsehen', 'Platform'),
('Platform.settings.edit', 'Platform', 'Kann globale Einstellungen bearbeiten', 'Platform'),
('Platform.users.view', 'Platform', 'Kann die globale Benutzerübersicht einsehen', 'Platform'),
('Platform.auditLog.view', 'Platform', 'Kann das globale Änderungsprotokoll einsehen', 'Platform'),
('Platform.auditLog.export', 'Platform', 'Kann das globale Änderungsprotokoll exportieren', 'Platform'),
('Platform.roles.manage', 'Platform', 'Kann globale Rollen verwalten', 'Platform');

INSERT INTO role_templates (role_key,name,color,is_system,scope) VALUES
('PlatformAdmin', 'Website Administrator', '#9333ea', 1, 'Platform'),
('OrganizationAdmin', 'Organisationsadministrator', '#dc2626', 1, 'Organization'),
('Materialwart', 'Materialwart', '#2563eb', 0, 'Organization'),
('Gruppenleitung', 'Gruppenleitung', '#16a34a', 0, 'Organization'),
('Küchenteam', 'Küchenteam', '#ea580c', 0, 'Organization'),
('Inventurhelfer', 'Inventurhelfer', '#9333ea', 0, 'Organization'),
('Mitglied', 'Mitglied', '#64748b', 0, 'Organization'),
('Leser', 'Leser', '#94a3b8', 0, 'Organization');

CREATE TEMPORARY TABLE seed_grants (role_key VARCHAR(100) NOT NULL, permission_key VARCHAR(150) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, PRIMARY KEY(role_key,permission_key));
INSERT INTO seed_grants (role_key,permission_key) VALUES
('OrganizationAdmin', 'Material.view'),
('Materialwart', 'Material.view'),
('Gruppenleitung', 'Material.view'),
('Küchenteam', 'Material.view'),
('Inventurhelfer', 'Material.view'),
('Mitglied', 'Material.view'),
('Leser', 'Material.view'),
('OrganizationAdmin', 'Material.edit'),
('Materialwart', 'Material.edit'),
('OrganizationAdmin', 'Material.delete'),
('OrganizationAdmin', 'Material.create'),
('Materialwart', 'Material.create'),
('OrganizationAdmin', 'Material.copy'),
('Materialwart', 'Material.copy'),
('OrganizationAdmin', 'Material.export'),
('Materialwart', 'Material.export'),
('OrganizationAdmin', 'Material.import'),
('Materialwart', 'Material.import'),
('OrganizationAdmin', 'Material.archive'),
('Materialwart', 'Material.archive'),
('OrganizationAdmin', 'Material.restore'),
('Materialwart', 'Material.restore'),
('OrganizationAdmin', 'Material.history'),
('Materialwart', 'Material.history'),
('OrganizationAdmin', 'Material.stock'),
('Materialwart', 'Material.stock'),
('OrganizationAdmin', 'Damage.create'),
('Materialwart', 'Damage.create'),
('Gruppenleitung', 'Damage.create'),
('Küchenteam', 'Damage.create'),
('Mitglied', 'Damage.create'),
('OrganizationAdmin', 'Damage.delete'),
('OrganizationAdmin', 'Damage.view'),
('Materialwart', 'Damage.view'),
('Gruppenleitung', 'Damage.view'),
('OrganizationAdmin', 'Damage.edit'),
('Materialwart', 'Damage.edit'),
('OrganizationAdmin', 'Damage.assign'),
('Materialwart', 'Damage.assign'),
('OrganizationAdmin', 'Damage.resolve'),
('Materialwart', 'Damage.resolve'),
('OrganizationAdmin', 'Damage.reopen'),
('Materialwart', 'Damage.reopen'),
('OrganizationAdmin', 'Damage.edit.own'),
('Materialwart', 'Damage.edit.own'),
('Gruppenleitung', 'Damage.edit.own'),
('Küchenteam', 'Damage.edit.own'),
('Mitglied', 'Damage.edit.own'),
('OrganizationAdmin', 'Damage.delete.own'),
('Materialwart', 'Damage.delete.own'),
('OrganizationAdmin', 'User.create'),
('OrganizationAdmin', 'User.delete'),
('OrganizationAdmin', 'User.edit'),
('OrganizationAdmin', 'User.view'),
('OrganizationAdmin', 'User.assignRole'),
('OrganizationAdmin', 'User.resetPassword'),
('OrganizationAdmin', 'User.reset2FA'),
('OrganizationAdmin', 'User.lock'),
('OrganizationAdmin', 'User.unlock'),
('OrganizationAdmin', 'User.revokeSessions'),
('OrganizationAdmin', 'MasterData.create'),
('OrganizationAdmin', 'MasterData.delete'),
('OrganizationAdmin', 'MasterData.view'),
('Materialwart', 'MasterData.view'),
('OrganizationAdmin', 'MasterData.edit'),
('OrganizationAdmin', 'Cookbook.create'),
('Küchenteam', 'Cookbook.create'),
('OrganizationAdmin', 'Cookbook.delete'),
('OrganizationAdmin', 'Cookbook.view'),
('Materialwart', 'Cookbook.view'),
('Gruppenleitung', 'Cookbook.view'),
('Küchenteam', 'Cookbook.view'),
('Inventurhelfer', 'Cookbook.view'),
('Mitglied', 'Cookbook.view'),
('Leser', 'Cookbook.view'),
('OrganizationAdmin', 'Cookbook.edit'),
('Küchenteam', 'Cookbook.edit'),
('OrganizationAdmin', 'Cookbook.copy'),
('Küchenteam', 'Cookbook.copy'),
('OrganizationAdmin', 'Cookbook.export'),
('Küchenteam', 'Cookbook.export'),
('OrganizationAdmin', 'Cookbook.print'),
('Gruppenleitung', 'Cookbook.print'),
('Küchenteam', 'Cookbook.print'),
('OrganizationAdmin', 'Cookbook.import'),
('Küchenteam', 'Cookbook.import'),
('OrganizationAdmin', 'Inventory.create'),
('Materialwart', 'Inventory.create'),
('OrganizationAdmin', 'Inventory.delete'),
('OrganizationAdmin', 'Inventory.edit'),
('Materialwart', 'Inventory.edit'),
('OrganizationAdmin', 'Inventory.view'),
('Materialwart', 'Inventory.view'),
('Gruppenleitung', 'Inventory.view'),
('Inventurhelfer', 'Inventory.view'),
('OrganizationAdmin', 'Inventory.start'),
('Materialwart', 'Inventory.start'),
('OrganizationAdmin', 'Inventory.scan'),
('Materialwart', 'Inventory.scan'),
('Gruppenleitung', 'Inventory.scan'),
('Inventurhelfer', 'Inventory.scan'),
('OrganizationAdmin', 'Inventory.complete'),
('Materialwart', 'Inventory.complete'),
('OrganizationAdmin', 'Inventory.reopen'),
('Materialwart', 'Inventory.reopen'),
('OrganizationAdmin', 'Inventory.export'),
('Materialwart', 'Inventory.export'),
('OrganizationAdmin', 'QRCode.create'),
('Materialwart', 'QRCode.create'),
('OrganizationAdmin', 'QRCode.delete'),
('OrganizationAdmin', 'QRCode.view'),
('Materialwart', 'QRCode.view'),
('OrganizationAdmin', 'QRCode.edit'),
('Materialwart', 'QRCode.edit'),
('OrganizationAdmin', 'QRCode.scan'),
('Materialwart', 'QRCode.scan'),
('Gruppenleitung', 'QRCode.scan'),
('Küchenteam', 'QRCode.scan'),
('Inventurhelfer', 'QRCode.scan'),
('Mitglied', 'QRCode.scan'),
('OrganizationAdmin', 'QRCode.print'),
('Materialwart', 'QRCode.print'),
('OrganizationAdmin', 'QRCode.export'),
('Materialwart', 'QRCode.export'),
('OrganizationAdmin', 'QRCode.assign'),
('Materialwart', 'QRCode.assign'),
('OrganizationAdmin', 'Role.create'),
('OrganizationAdmin', 'Role.delete'),
('OrganizationAdmin', 'Role.view'),
('OrganizationAdmin', 'Role.edit'),
('OrganizationAdmin', 'Role.assignPermissions'),
('OrganizationAdmin', 'Role.copy'),
('OrganizationAdmin', 'Task.create'),
('Materialwart', 'Task.create'),
('Gruppenleitung', 'Task.create'),
('OrganizationAdmin', 'Task.delete'),
('OrganizationAdmin', 'Task.view'),
('Materialwart', 'Task.view'),
('Gruppenleitung', 'Task.view'),
('OrganizationAdmin', 'Task.edit'),
('Materialwart', 'Task.edit'),
('Gruppenleitung', 'Task.edit'),
('OrganizationAdmin', 'Task.assign'),
('Materialwart', 'Task.assign'),
('Gruppenleitung', 'Task.assign'),
('OrganizationAdmin', 'Task.complete'),
('Materialwart', 'Task.complete'),
('Gruppenleitung', 'Task.complete'),
('OrganizationAdmin', 'Task.reopen'),
('Materialwart', 'Task.reopen'),
('Gruppenleitung', 'Task.reopen'),
('OrganizationAdmin', 'Task.view.own'),
('Materialwart', 'Task.view.own'),
('Gruppenleitung', 'Task.view.own'),
('Küchenteam', 'Task.view.own'),
('Mitglied', 'Task.view.own'),
('OrganizationAdmin', 'Task.complete.own'),
('Materialwart', 'Task.complete.own'),
('Gruppenleitung', 'Task.complete.own'),
('Küchenteam', 'Task.complete.own'),
('Mitglied', 'Task.complete.own'),
('OrganizationAdmin', 'Settings.view'),
('OrganizationAdmin', 'Settings.edit'),
('OrganizationAdmin', 'AuditLog.view'),
('OrganizationAdmin', 'AuditLog.export'),
('OrganizationAdmin', 'Dashboard.view'),
('Materialwart', 'Dashboard.view'),
('Gruppenleitung', 'Dashboard.view'),
('Küchenteam', 'Dashboard.view'),
('Inventurhelfer', 'Dashboard.view'),
('Mitglied', 'Dashboard.view'),
('Leser', 'Dashboard.view'),
('PlatformAdmin', 'Organization.create'),
('PlatformAdmin', 'Organization.view'),
('PlatformAdmin', 'Organization.edit'),
('PlatformAdmin', 'Organization.delete'),
('PlatformAdmin', 'Organization.suspend'),
('PlatformAdmin', 'Organization.restore'),
('PlatformAdmin', 'Organization.access'),
('PlatformAdmin', 'Organization.assignAdmin'),
('PlatformAdmin', 'Platform.settings.view'),
('PlatformAdmin', 'Platform.settings.edit'),
('PlatformAdmin', 'Platform.users.view'),
('PlatformAdmin', 'Platform.auditLog.view'),
('PlatformAdmin', 'Platform.auditLog.export'),
('PlatformAdmin', 'Platform.roles.manage');

INSERT INTO role_template_permissions (template_id,permission_id,scope)
SELECT t.id,p.id,t.scope FROM seed_grants g
JOIN role_templates t ON t.role_key=g.role_key
JOIN permissions p ON p.permission_key=g.permission_key AND p.scope=t.scope;
DROP TEMPORARY TABLE seed_grants;

INSERT INTO platform_roles (role_key,name,color,is_system)
SELECT role_key,name,color,is_system FROM role_templates WHERE scope='Platform';
INSERT INTO platform_role_permissions (role_id,permission_id,scope)
SELECT r.id,tp.permission_id,'Platform' FROM platform_roles r
JOIN role_templates t ON t.role_key=r.role_key AND t.scope='Platform'
JOIN role_template_permissions tp ON tp.template_id=t.id;
COMMIT;

-- Effective grants from active memberships. Backend still must check own/assigned,
-- workflow states, delegation, authentication and organization-specific resource IDs.
CREATE VIEW effective_organization_permissions AS
SELECT DISTINCT m.organization_id,m.user_id,p.permission_key
FROM organization_members m
JOIN organizations o ON o.id=m.organization_id AND o.status='active'
JOIN users u ON u.id=m.user_id AND u.is_active=TRUE
JOIN organization_member_roles mr ON mr.organization_id=m.organization_id AND mr.user_id=m.user_id
JOIN role_permissions rp ON rp.role_id=mr.role_id
JOIN permissions p ON p.id=rp.permission_id AND p.scope='Organization'
WHERE m.status='active';

CREATE VIEW effective_platform_permissions AS
SELECT DISTINCT u.id AS user_id,p.permission_key
FROM users u JOIN user_platform_roles ur ON ur.user_id=u.id
JOIN platform_role_permissions rp ON rp.role_id=ur.role_id
JOIN permissions p ON p.id=rp.permission_id AND p.scope='Platform'
WHERE u.is_active=TRUE;

-- Call from backend in a transaction for a NEW organization, along with creation
-- of its first active member and assignment of OrganizationAdmin. No implicit grants.
DELIMITER $$
CREATE PROCEDURE seed_organization_roles(IN p_organization_id BIGINT UNSIGNED)
BEGIN
  IF NOT EXISTS (SELECT 1 FROM organizations WHERE id=p_organization_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Organization does not exist';
  END IF;
  IF EXISTS (SELECT 1 FROM roles WHERE organization_id=p_organization_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Roles already exist; do not overwrite customized roles';
  END IF;
  INSERT INTO roles (organization_id,role_key,name,color,is_system)
  SELECT p_organization_id,role_key,name,color,is_system FROM role_templates WHERE scope='Organization';
  INSERT INTO role_permissions (role_id,permission_id,scope)
  SELECT r.id,tp.permission_id,'Organization' FROM roles r
  JOIN role_templates t ON t.role_key=r.role_key AND t.scope='Organization'
  JOIN role_template_permissions tp ON tp.template_id=t.id
  WHERE r.organization_id=p_organization_id;
END$$
DELIMITER ;

-- Example (do not execute until identity and first administrator are verified):
-- START TRANSACTION;
-- INSERT INTO organizations (slug,name) VALUES ('don-bosco','DPSG Don Bosco');
-- SET @org_id=LAST_INSERT_ID();
-- CALL seed_organization_roles(@org_id);
-- INSERT INTO organization_members (organization_id,user_id,status) VALUES (@org_id,@verified_user_id,'active');
-- INSERT INTO organization_member_roles (organization_id,user_id,role_id)
-- SELECT @org_id,@verified_user_id,id FROM roles WHERE organization_id=@org_id AND role_key='OrganizationAdmin';
-- COMMIT;
-- Bootstrap PlatformAdmin separately using verified user ID and a privileged process.
-- INSERT INTO user_platform_roles (user_id,role_id)
-- SELECT @verified_user_id,id FROM platform_roles WHERE role_key='PlatformAdmin';
-- PlatformAdmin may use a separately authorized OrganizationAdmin membership to obtain local rights.
-- Never interpret Organization.access alone as a grant of local permissions.
-- User.delete / lock / unlock affect membership only. Password/2FA/global session resets
-- require separately designed identity-level authorization and cannot be granted by local roles alone.
-- Prevent deletion/demotion of final admins, escalation and cross-tenant resource access in backend.
-- Audit logs should be append-only for application credentials, with no secrets in details.
-- .all semantics (if later enabled): explicit root allowlist, same scope, no bypass of resource checks.

-- Seed verification:
SELECT scope,COUNT(*) AS permission_count FROM permissions GROUP BY scope;
SELECT t.role_key,COUNT(tp.permission_id) AS grant_count FROM role_templates t
LEFT JOIN role_template_permissions tp ON tp.template_id=t.id GROUP BY t.id,t.role_key;
