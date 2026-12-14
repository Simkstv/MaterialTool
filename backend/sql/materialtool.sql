-- phpMyAdmin SQL Dump
-- version 5.2.1
-- https://www.phpmyadmin.net/
--
-- Host: 127.0.0.1
-- Generation Time: Dec 14, 2026 at 03:30 PM
-- Server version: 10.4.32-MariaDB
-- PHP Version: 8.2.12

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Database: `materialtool`
--

DELIMITER $$
--
-- Procedures
--
CREATE DEFINER=`root`@`localhost` PROCEDURE `seed_organization_roles` (IN `p_organization_id` BIGINT UNSIGNED)   BEGIN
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

-- --------------------------------------------------------

--
-- Table structure for table `audit_logs`
--

CREATE TABLE `audit_logs` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `organization_id` bigint(20) UNSIGNED DEFAULT NULL,
  `actor_user_id` bigint(20) UNSIGNED DEFAULT NULL,
  `action` varchar(150) NOT NULL,
  `target_type` varchar(100) DEFAULT NULL,
  `target_id` varchar(100) DEFAULT NULL,
  `details` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`details`)),
  `created_at` datetime(6) NOT NULL DEFAULT current_timestamp(6)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Stand-in structure for view `effective_organization_permissions`
-- (See below for the actual view)
--
CREATE TABLE `effective_organization_permissions` (
`organization_id` bigint(20) unsigned
,`user_id` bigint(20) unsigned
,`permission_key` varchar(150)
);

-- --------------------------------------------------------

--
-- Stand-in structure for view `effective_platform_permissions`
-- (See below for the actual view)
--
CREATE TABLE `effective_platform_permissions` (
`user_id` bigint(20) unsigned
,`permission_key` varchar(150)
);

-- --------------------------------------------------------

--
-- Table structure for table `organizations`
--

CREATE TABLE `organizations` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `slug` varchar(100) NOT NULL,
  `name` varchar(150) NOT NULL,
  `description` text DEFAULT NULL,
  `logo_key` varchar(255) DEFAULT NULL,
  `status` enum('active','suspended','archived') NOT NULL DEFAULT 'active',
  `created_at` datetime(6) NOT NULL DEFAULT current_timestamp(6),
  `updated_at` datetime(6) NOT NULL DEFAULT current_timestamp(6) ON UPDATE current_timestamp(6)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `organization_members`
--

CREATE TABLE `organization_members` (
  `organization_id` bigint(20) UNSIGNED NOT NULL,
  `user_id` bigint(20) UNSIGNED NOT NULL,
  `status` enum('active','invited','suspended') NOT NULL DEFAULT 'invited',
  `joined_at` datetime(6) NOT NULL DEFAULT current_timestamp(6)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `organization_member_roles`
--

CREATE TABLE `organization_member_roles` (
  `organization_id` bigint(20) UNSIGNED NOT NULL,
  `user_id` bigint(20) UNSIGNED NOT NULL,
  `role_id` bigint(20) UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `permissions`
--

CREATE TABLE `permissions` (
  `id` int(10) UNSIGNED NOT NULL,
  `permission_key` varchar(150) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `permission_root` varchar(60) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `description` varchar(500) NOT NULL,
  `scope` enum('Organization','Platform') NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `permissions`
--

INSERT INTO `permissions` (`id`, `permission_key`, `permission_root`, `description`, `scope`) VALUES
(1, 'Material.all', 'Material', 'Alle Berechtigungen für Material', 'Organization'),
(2, 'Material.view', 'Material', 'Kann Material ansehen', 'Organization'),
(3, 'Material.edit', 'Material', 'Kann Material bearbeiten', 'Organization'),
(4, 'Material.delete', 'Material', 'Kann Material löschen', 'Organization'),
(5, 'Material.create', 'Material', 'Kann Material anlegen', 'Organization'),
(6, 'Material.copy', 'Material', 'Kann Material duplizieren', 'Organization'),
(7, 'Material.export', 'Material', 'Kann Materialdaten exportieren', 'Organization'),
(8, 'Material.import', 'Material', 'Kann Materialdaten importieren', 'Organization'),
(9, 'Material.archive', 'Material', 'Kann Material archivieren', 'Organization'),
(10, 'Material.restore', 'Material', 'Kann archiviertes Material wiederherstellen', 'Organization'),
(11, 'Material.history', 'Material', 'Kann den Materialverlauf einsehen', 'Organization'),
(12, 'Material.stock', 'Material', 'Kann Materialbestände verändern', 'Organization'),
(13, 'Damage.all', 'Damage', 'Alle Berechtigungen für Schadensmeldungen', 'Organization'),
(14, 'Damage.create', 'Damage', 'Kann Schadensmeldungen erstellen', 'Organization'),
(15, 'Damage.delete', 'Damage', 'Kann alle Schadensmeldungen löschen', 'Organization'),
(16, 'Damage.view', 'Damage', 'Kann Schadensmeldungen ansehen', 'Organization'),
(17, 'Damage.edit', 'Damage', 'Kann alle Schadensmeldungen bearbeiten', 'Organization'),
(18, 'Damage.assign', 'Damage', 'Kann Schadensmeldungen Personen zuweisen', 'Organization'),
(19, 'Damage.resolve', 'Damage', 'Kann Schadensmeldungen als behoben markieren', 'Organization'),
(20, 'Damage.reopen', 'Damage', 'Kann abgeschlossene Schadensmeldungen erneut öffnen', 'Organization'),
(21, 'Damage.edit.own', 'Damage', 'Kann eigene Schadensmeldungen bearbeiten', 'Organization'),
(22, 'Damage.delete.own', 'Damage', 'Kann eigene Schadensmeldungen löschen', 'Organization'),
(23, 'User.all', 'User', 'Alle Berechtigungen für die Benutzerverwaltung', 'Organization'),
(24, 'User.create', 'User', 'Kann Benutzer erstellen', 'Organization'),
(25, 'User.delete', 'User', 'Kann Benutzer löschen', 'Organization'),
(26, 'User.edit', 'User', 'Kann Benutzerdaten bearbeiten (ohne Rollen und Sicherheitsfunktionen)', 'Organization'),
(27, 'User.view', 'User', 'Kann Benutzer ansehen', 'Organization'),
(28, 'User.assignRole', 'User', 'Kann Benutzerrollen zuweisen und entziehen', 'Organization'),
(29, 'User.resetPassword', 'User', 'Kann Passwortzurücksetzungen veranlassen', 'Organization'),
(30, 'User.reset2FA', 'User', 'Kann Zwei-Faktor-Authentifizierung zurücksetzen', 'Organization'),
(31, 'User.lock', 'User', 'Kann Benutzerkonten sperren', 'Organization'),
(32, 'User.unlock', 'User', 'Kann Benutzerkonten entsperren', 'Organization'),
(33, 'User.revokeSessions', 'User', 'Kann aktive Benutzersitzungen beenden', 'Organization'),
(34, 'MasterData.all', 'MasterData', 'Alle Berechtigungen für Stammdaten', 'Organization'),
(35, 'MasterData.create', 'MasterData', 'Kann Stammdaten erstellen', 'Organization'),
(36, 'MasterData.delete', 'MasterData', 'Kann Stammdaten löschen', 'Organization'),
(37, 'MasterData.view', 'MasterData', 'Kann Stammdaten ansehen', 'Organization'),
(38, 'MasterData.edit', 'MasterData', 'Kann Stammdaten bearbeiten', 'Organization'),
(39, 'Cookbook.all', 'Cookbook', 'Alle Berechtigungen für das Kochbuch', 'Organization'),
(40, 'Cookbook.create', 'Cookbook', 'Kann Rezepte erstellen', 'Organization'),
(41, 'Cookbook.delete', 'Cookbook', 'Kann Rezepte löschen', 'Organization'),
(42, 'Cookbook.view', 'Cookbook', 'Kann Rezepte ansehen', 'Organization'),
(43, 'Cookbook.edit', 'Cookbook', 'Kann Rezepte bearbeiten', 'Organization'),
(44, 'Cookbook.copy', 'Cookbook', 'Kann Rezepte kopieren', 'Organization'),
(45, 'Cookbook.export', 'Cookbook', 'Kann Rezepte exportieren', 'Organization'),
(46, 'Cookbook.print', 'Cookbook', 'Kann Rezepte drucken', 'Organization'),
(47, 'Cookbook.import', 'Cookbook', 'Kann Rezepte importieren', 'Organization'),
(48, 'Inventory.all', 'Inventory', 'Alle Berechtigungen für Inventuren', 'Organization'),
(49, 'Inventory.create', 'Inventory', 'Kann Inventuren erstellen', 'Organization'),
(50, 'Inventory.delete', 'Inventory', 'Kann Inventuren löschen', 'Organization'),
(51, 'Inventory.edit', 'Inventory', 'Kann Inventuren bearbeiten', 'Organization'),
(52, 'Inventory.view', 'Inventory', 'Kann Inventuren ansehen', 'Organization'),
(53, 'Inventory.start', 'Inventory', 'Kann Inventuren starten', 'Organization'),
(54, 'Inventory.scan', 'Inventory', 'Kann Material während einer Inventur erfassen', 'Organization'),
(55, 'Inventory.complete', 'Inventory', 'Kann Inventuren abschließen', 'Organization'),
(56, 'Inventory.reopen', 'Inventory', 'Kann abgeschlossene Inventuren erneut öffnen', 'Organization'),
(57, 'Inventory.export', 'Inventory', 'Kann Inventurergebnisse exportieren', 'Organization'),
(58, 'QRCode.all', 'QRCode', 'Alle Berechtigungen für QR-Codes', 'Organization'),
(59, 'QRCode.create', 'QRCode', 'Kann QR-Codes erstellen', 'Organization'),
(60, 'QRCode.delete', 'QRCode', 'Kann QR-Codes löschen', 'Organization'),
(61, 'QRCode.view', 'QRCode', 'Kann QR-Codes ansehen', 'Organization'),
(62, 'QRCode.edit', 'QRCode', 'Kann QR-Codes bearbeiten', 'Organization'),
(63, 'QRCode.scan', 'QRCode', 'Kann QR-Codes scannen', 'Organization'),
(64, 'QRCode.print', 'QRCode', 'Kann QR-Codes drucken', 'Organization'),
(65, 'QRCode.export', 'QRCode', 'Kann QR-Codes herunterladen', 'Organization'),
(66, 'QRCode.assign', 'QRCode', 'Kann QR-Codes Material zuweisen', 'Organization'),
(67, 'Role.all', 'Role', 'Alle Berechtigungen für die Rollenverwaltung', 'Organization'),
(68, 'Role.create', 'Role', 'Kann Rollen erstellen', 'Organization'),
(69, 'Role.delete', 'Role', 'Kann Rollen löschen', 'Organization'),
(70, 'Role.view', 'Role', 'Kann Rollen ansehen', 'Organization'),
(71, 'Role.edit', 'Role', 'Kann Rollenname und Rollenfarbe bearbeiten', 'Organization'),
(72, 'Role.assignPermissions', 'Role', 'Kann Rollen Berechtigungen zuweisen und entziehen', 'Organization'),
(73, 'Role.copy', 'Role', 'Kann Rollen duplizieren', 'Organization'),
(74, 'Task.all', 'Task', 'Alle Berechtigungen für Aufgaben', 'Organization'),
(75, 'Task.create', 'Task', 'Kann Aufgaben erstellen', 'Organization'),
(76, 'Task.delete', 'Task', 'Kann Aufgaben löschen', 'Organization'),
(77, 'Task.view', 'Task', 'Kann alle Aufgaben ansehen', 'Organization'),
(78, 'Task.edit', 'Task', 'Kann Aufgaben bearbeiten', 'Organization'),
(79, 'Task.assign', 'Task', 'Kann Aufgaben Personen zuweisen', 'Organization'),
(80, 'Task.complete', 'Task', 'Kann alle Aufgaben abschließen', 'Organization'),
(81, 'Task.reopen', 'Task', 'Kann abgeschlossene Aufgaben erneut öffnen', 'Organization'),
(82, 'Task.view.own', 'Task', 'Kann eigene oder zugewiesene Aufgaben ansehen', 'Organization'),
(83, 'Task.complete.own', 'Task', 'Kann zugewiesene Aufgaben abschließen', 'Organization'),
(84, 'Settings.all', 'Settings', 'Alle Berechtigungen für Systemeinstellungen', 'Organization'),
(85, 'Settings.view', 'Settings', 'Kann Systemeinstellungen ansehen', 'Organization'),
(86, 'Settings.edit', 'Settings', 'Kann Systemeinstellungen bearbeiten', 'Organization'),
(87, 'AuditLog.all', 'AuditLog', 'Alle Berechtigungen für das Änderungsprotokoll', 'Organization'),
(88, 'AuditLog.view', 'AuditLog', 'Kann das Änderungsprotokoll ansehen', 'Organization'),
(89, 'AuditLog.export', 'AuditLog', 'Kann das Änderungsprotokoll exportieren', 'Organization'),
(90, 'Dashboard.view', 'Dashboard', 'Kann das Dashboard ansehen', 'Organization'),
(91, 'Organization.all', 'Organization', 'Alle globalen Organisationsberechtigungen', 'Platform'),
(92, 'Organization.create', 'Organization', 'Kann Organisationen erstellen', 'Platform'),
(93, 'Organization.view', 'Organization', 'Kann Organisationen einsehen', 'Platform'),
(94, 'Organization.edit', 'Organization', 'Kann Organisationen bearbeiten', 'Platform'),
(95, 'Organization.delete', 'Organization', 'Kann Organisationen löschen', 'Platform'),
(96, 'Organization.suspend', 'Organization', 'Kann Organisationen sperren', 'Platform'),
(97, 'Organization.restore', 'Organization', 'Kann Organisationen reaktivieren', 'Platform'),
(98, 'Organization.access', 'Organization', 'Kann in Organisationsbereiche wechseln; fachliche Rechte separat prüfen', 'Platform'),
(99, 'Organization.assignAdmin', 'Organization', 'Kann Organisationsadministratoren zuweisen und entziehen', 'Platform'),
(100, 'Platform.all', 'Platform', 'Alle globalen Plattformberechtigungen', 'Platform'),
(101, 'Platform.settings.view', 'Platform', 'Kann globale Einstellungen einsehen', 'Platform'),
(102, 'Platform.settings.edit', 'Platform', 'Kann globale Einstellungen bearbeiten', 'Platform'),
(103, 'Platform.users.view', 'Platform', 'Kann die globale Benutzerübersicht einsehen', 'Platform'),
(104, 'Platform.auditLog.view', 'Platform', 'Kann das globale Änderungsprotokoll einsehen', 'Platform'),
(105, 'Platform.auditLog.export', 'Platform', 'Kann das globale Änderungsprotokoll exportieren', 'Platform'),
(106, 'Platform.roles.manage', 'Platform', 'Kann globale Rollen verwalten', 'Platform');

-- --------------------------------------------------------

--
-- Table structure for table `platform_roles`
--

CREATE TABLE `platform_roles` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `role_key` varchar(100) NOT NULL,
  `name` varchar(100) NOT NULL,
  `color` char(7) NOT NULL DEFAULT '#9333ea',
  `is_system` tinyint(1) NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `platform_roles`
--

INSERT INTO `platform_roles` (`id`, `role_key`, `name`, `color`, `is_system`) VALUES
(1, 'PlatformAdmin', 'Website Administrator', '#9333ea', 1);

-- --------------------------------------------------------

--
-- Table structure for table `platform_role_permissions`
--

CREATE TABLE `platform_role_permissions` (
  `role_id` bigint(20) UNSIGNED NOT NULL,
  `permission_id` int(10) UNSIGNED NOT NULL,
  `scope` enum('Organization','Platform') NOT NULL DEFAULT 'Platform'
) ;

--
-- Dumping data for table `platform_role_permissions`
--

INSERT INTO `platform_role_permissions` (`role_id`, `permission_id`, `scope`) VALUES
(1, 92, 'Platform'),
(1, 93, 'Platform'),
(1, 94, 'Platform'),
(1, 95, 'Platform'),
(1, 96, 'Platform'),
(1, 97, 'Platform'),
(1, 98, 'Platform'),
(1, 99, 'Platform'),
(1, 101, 'Platform'),
(1, 102, 'Platform'),
(1, 103, 'Platform'),
(1, 104, 'Platform'),
(1, 105, 'Platform'),
(1, 106, 'Platform');

-- --------------------------------------------------------

--
-- Table structure for table `roles`
--

CREATE TABLE `roles` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `organization_id` bigint(20) UNSIGNED NOT NULL,
  `role_key` varchar(100) NOT NULL,
  `name` varchar(100) NOT NULL,
  `color` char(7) NOT NULL DEFAULT '#64748b',
  `is_system` tinyint(1) NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `role_permissions`
--

CREATE TABLE `role_permissions` (
  `role_id` bigint(20) UNSIGNED NOT NULL,
  `permission_id` int(10) UNSIGNED NOT NULL,
  `scope` enum('Organization','Platform') NOT NULL DEFAULT 'Organization'
) ;

-- --------------------------------------------------------

--
-- Table structure for table `role_templates`
--

CREATE TABLE `role_templates` (
  `id` int(10) UNSIGNED NOT NULL,
  `role_key` varchar(100) NOT NULL,
  `name` varchar(100) NOT NULL,
  `color` char(7) NOT NULL,
  `is_system` tinyint(1) NOT NULL DEFAULT 0,
  `scope` enum('Organization','Platform') NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `role_templates`
--

INSERT INTO `role_templates` (`id`, `role_key`, `name`, `color`, `is_system`, `scope`) VALUES
(1, 'PlatformAdmin', 'Website Administrator', '#9333ea', 1, 'Platform'),
(2, 'OrganizationAdmin', 'Organisationsadministrator', '#dc2626', 1, 'Organization'),
(3, 'Materialwart', 'Materialwart', '#2563eb', 0, 'Organization'),
(4, 'Gruppenleitung', 'Gruppenleitung', '#16a34a', 0, 'Organization'),
(5, 'Küchenteam', 'Küchenteam', '#ea580c', 0, 'Organization'),
(6, 'Inventurhelfer', 'Inventurhelfer', '#9333ea', 0, 'Organization'),
(7, 'Mitglied', 'Mitglied', '#64748b', 0, 'Organization'),
(8, 'Leser', 'Leser', '#94a3b8', 0, 'Organization');

-- --------------------------------------------------------

--
-- Table structure for table `role_template_permissions`
--

CREATE TABLE `role_template_permissions` (
  `template_id` int(10) UNSIGNED NOT NULL,
  `permission_id` int(10) UNSIGNED NOT NULL,
  `scope` enum('Organization','Platform') NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `role_template_permissions`
--

INSERT INTO `role_template_permissions` (`template_id`, `permission_id`, `scope`) VALUES
(1, 92, 'Platform'),
(1, 93, 'Platform'),
(1, 94, 'Platform'),
(1, 95, 'Platform'),
(1, 96, 'Platform'),
(1, 97, 'Platform'),
(1, 98, 'Platform'),
(1, 99, 'Platform'),
(1, 101, 'Platform'),
(1, 102, 'Platform'),
(1, 103, 'Platform'),
(1, 104, 'Platform'),
(1, 105, 'Platform'),
(1, 106, 'Platform'),
(2, 2, 'Organization'),
(2, 3, 'Organization'),
(2, 4, 'Organization'),
(2, 5, 'Organization'),
(2, 6, 'Organization'),
(2, 7, 'Organization'),
(2, 8, 'Organization'),
(2, 9, 'Organization'),
(2, 10, 'Organization'),
(2, 11, 'Organization'),
(2, 12, 'Organization'),
(2, 14, 'Organization'),
(2, 15, 'Organization'),
(2, 16, 'Organization'),
(2, 17, 'Organization'),
(2, 18, 'Organization'),
(2, 19, 'Organization'),
(2, 20, 'Organization'),
(2, 21, 'Organization'),
(2, 22, 'Organization'),
(2, 24, 'Organization'),
(2, 25, 'Organization'),
(2, 26, 'Organization'),
(2, 27, 'Organization'),
(2, 28, 'Organization'),
(2, 29, 'Organization'),
(2, 30, 'Organization'),
(2, 31, 'Organization'),
(2, 32, 'Organization'),
(2, 33, 'Organization'),
(2, 35, 'Organization'),
(2, 36, 'Organization'),
(2, 37, 'Organization'),
(2, 38, 'Organization'),
(2, 40, 'Organization'),
(2, 41, 'Organization'),
(2, 42, 'Organization'),
(2, 43, 'Organization'),
(2, 44, 'Organization'),
(2, 45, 'Organization'),
(2, 46, 'Organization'),
(2, 47, 'Organization'),
(2, 49, 'Organization'),
(2, 50, 'Organization'),
(2, 51, 'Organization'),
(2, 52, 'Organization'),
(2, 53, 'Organization'),
(2, 54, 'Organization'),
(2, 55, 'Organization'),
(2, 56, 'Organization'),
(2, 57, 'Organization'),
(2, 59, 'Organization'),
(2, 60, 'Organization'),
(2, 61, 'Organization'),
(2, 62, 'Organization'),
(2, 63, 'Organization'),
(2, 64, 'Organization'),
(2, 65, 'Organization'),
(2, 66, 'Organization'),
(2, 68, 'Organization'),
(2, 69, 'Organization'),
(2, 70, 'Organization'),
(2, 71, 'Organization'),
(2, 72, 'Organization'),
(2, 73, 'Organization'),
(2, 75, 'Organization'),
(2, 76, 'Organization'),
(2, 77, 'Organization'),
(2, 78, 'Organization'),
(2, 79, 'Organization'),
(2, 80, 'Organization'),
(2, 81, 'Organization'),
(2, 82, 'Organization'),
(2, 83, 'Organization'),
(2, 85, 'Organization'),
(2, 86, 'Organization'),
(2, 88, 'Organization'),
(2, 89, 'Organization'),
(2, 90, 'Organization'),
(3, 2, 'Organization'),
(3, 3, 'Organization'),
(3, 5, 'Organization'),
(3, 6, 'Organization'),
(3, 7, 'Organization'),
(3, 8, 'Organization'),
(3, 9, 'Organization'),
(3, 10, 'Organization'),
(3, 11, 'Organization'),
(3, 12, 'Organization'),
(3, 14, 'Organization'),
(3, 16, 'Organization'),
(3, 17, 'Organization'),
(3, 18, 'Organization'),
(3, 19, 'Organization'),
(3, 20, 'Organization'),
(3, 21, 'Organization'),
(3, 22, 'Organization'),
(3, 37, 'Organization'),
(3, 42, 'Organization'),
(3, 49, 'Organization'),
(3, 51, 'Organization'),
(3, 52, 'Organization'),
(3, 53, 'Organization'),
(3, 54, 'Organization'),
(3, 55, 'Organization'),
(3, 56, 'Organization'),
(3, 57, 'Organization'),
(3, 59, 'Organization'),
(3, 61, 'Organization'),
(3, 62, 'Organization'),
(3, 63, 'Organization'),
(3, 64, 'Organization'),
(3, 65, 'Organization'),
(3, 66, 'Organization'),
(3, 75, 'Organization'),
(3, 77, 'Organization'),
(3, 78, 'Organization'),
(3, 79, 'Organization'),
(3, 80, 'Organization'),
(3, 81, 'Organization'),
(3, 82, 'Organization'),
(3, 83, 'Organization'),
(3, 90, 'Organization'),
(4, 2, 'Organization'),
(4, 14, 'Organization'),
(4, 16, 'Organization'),
(4, 21, 'Organization'),
(4, 42, 'Organization'),
(4, 46, 'Organization'),
(4, 52, 'Organization'),
(4, 54, 'Organization'),
(4, 63, 'Organization'),
(4, 75, 'Organization'),
(4, 77, 'Organization'),
(4, 78, 'Organization'),
(4, 79, 'Organization'),
(4, 80, 'Organization'),
(4, 81, 'Organization'),
(4, 82, 'Organization'),
(4, 83, 'Organization'),
(4, 90, 'Organization'),
(5, 2, 'Organization'),
(5, 14, 'Organization'),
(5, 21, 'Organization'),
(5, 40, 'Organization'),
(5, 42, 'Organization'),
(5, 43, 'Organization'),
(5, 44, 'Organization'),
(5, 45, 'Organization'),
(5, 46, 'Organization'),
(5, 47, 'Organization'),
(5, 63, 'Organization'),
(5, 82, 'Organization'),
(5, 83, 'Organization'),
(5, 90, 'Organization'),
(6, 2, 'Organization'),
(6, 42, 'Organization'),
(6, 52, 'Organization'),
(6, 54, 'Organization'),
(6, 63, 'Organization'),
(6, 90, 'Organization'),
(7, 2, 'Organization'),
(7, 14, 'Organization'),
(7, 21, 'Organization'),
(7, 42, 'Organization'),
(7, 63, 'Organization'),
(7, 82, 'Organization'),
(7, 83, 'Organization'),
(7, 90, 'Organization'),
(8, 2, 'Organization'),
(8, 42, 'Organization'),
(8, 90, 'Organization');

-- --------------------------------------------------------

--
-- Table structure for table `users`
--

CREATE TABLE `users` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `firstname` varchar(100) NOT NULL,
  `lastname` varchar(100) NOT NULL,
  `email` varchar(254) NOT NULL,
  `password_hash` varchar(512) DEFAULT NULL,
  `avatar_key` varchar(100) DEFAULT NULL,
  `auth_subject` varchar(191) DEFAULT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `email_verified_at` datetime(6) DEFAULT NULL,
  `last_login_at` datetime(6) DEFAULT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT current_timestamp(6),
  `updated_at` datetime(6) NOT NULL DEFAULT current_timestamp(6) ON UPDATE current_timestamp(6)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `users`
--

INSERT INTO `users` (`id`, `firstname`, `lastname`, `email`, `password_hash`, `avatar_key`, `auth_subject`, `is_active`, `email_verified_at`, `last_login_at`, `created_at`, `updated_at`) VALUES
(1, 'Web', 'Admin', 'webadmin@admin.de', 'AQAAAAIAAYagAAAAEC1jMIHyf2/JNRGu2mM1DPtwl6W5sB5zh4BL186y2snsTrBP2gwq+4wGt1PqkAKcfQ==', NULL, NULL, 1, NULL, '2026-12-14 14:30:28.344464', '2026-12-14 14:42:39.897085', '2026-12-14 15:30:28.344464');

-- --------------------------------------------------------

--
-- Table structure for table `user_platform_roles`
--

CREATE TABLE `user_platform_roles` (
  `user_id` bigint(20) UNSIGNED NOT NULL,
  `role_id` bigint(20) UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `user_platform_roles`
--

INSERT INTO `user_platform_roles` (`user_id`, `role_id`) VALUES
(1, 1);

-- --------------------------------------------------------

--
-- Structure for view `effective_organization_permissions`
--
DROP TABLE IF EXISTS `effective_organization_permissions`;

CREATE ALGORITHM=UNDEFINED DEFINER=`root`@`localhost` SQL SECURITY DEFINER VIEW `effective_organization_permissions`  AS SELECT DISTINCT `m`.`organization_id` AS `organization_id`, `m`.`user_id` AS `user_id`, `p`.`permission_key` AS `permission_key` FROM (((((`organization_members` `m` join `organizations` `o` on(`o`.`id` = `m`.`organization_id` and `o`.`status` = 'active')) join `users` `u` on(`u`.`id` = `m`.`user_id` and `u`.`is_active` = 1)) join `organization_member_roles` `mr` on(`mr`.`organization_id` = `m`.`organization_id` and `mr`.`user_id` = `m`.`user_id`)) join `role_permissions` `rp` on(`rp`.`role_id` = `mr`.`role_id`)) join `permissions` `p` on(`p`.`id` = `rp`.`permission_id` and `p`.`scope` = 'Organization')) WHERE `m`.`status` = 'active' ;

-- --------------------------------------------------------

--
-- Structure for view `effective_platform_permissions`
--
DROP TABLE IF EXISTS `effective_platform_permissions`;

CREATE ALGORITHM=UNDEFINED DEFINER=`root`@`localhost` SQL SECURITY DEFINER VIEW `effective_platform_permissions`  AS SELECT DISTINCT `u`.`id` AS `user_id`, `p`.`permission_key` AS `permission_key` FROM (((`users` `u` join `user_platform_roles` `ur` on(`ur`.`user_id` = `u`.`id`)) join `platform_role_permissions` `rp` on(`rp`.`role_id` = `ur`.`role_id`)) join `permissions` `p` on(`p`.`id` = `rp`.`permission_id` and `p`.`scope` = 'Platform')) WHERE `u`.`is_active` = 1 ;

--
-- Indexes for dumped tables
--

--
-- Indexes for table `audit_logs`
--
ALTER TABLE `audit_logs`
  ADD PRIMARY KEY (`id`),
  ADD KEY `organization_id` (`organization_id`,`created_at`),
  ADD KEY `actor_user_id` (`actor_user_id`);

--
-- Indexes for table `organizations`
--
ALTER TABLE `organizations`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `slug` (`slug`);

--
-- Indexes for table `organization_members`
--
ALTER TABLE `organization_members`
  ADD PRIMARY KEY (`organization_id`,`user_id`),
  ADD KEY `user_id` (`user_id`);

--
-- Indexes for table `organization_member_roles`
--
ALTER TABLE `organization_member_roles`
  ADD PRIMARY KEY (`organization_id`,`user_id`,`role_id`),
  ADD KEY `organization_id` (`organization_id`,`role_id`);

--
-- Indexes for table `permissions`
--
ALTER TABLE `permissions`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `permission_key` (`permission_key`),
  ADD UNIQUE KEY `id` (`id`,`scope`);

--
-- Indexes for table `platform_roles`
--
ALTER TABLE `platform_roles`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `role_key` (`role_key`);

--
-- Indexes for table `platform_role_permissions`
--
ALTER TABLE `platform_role_permissions`
  ADD PRIMARY KEY (`role_id`,`permission_id`),
  ADD KEY `permission_id` (`permission_id`,`scope`);

--
-- Indexes for table `roles`
--
ALTER TABLE `roles`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `organization_id` (`organization_id`,`role_key`),
  ADD UNIQUE KEY `organization_id_2` (`organization_id`,`id`);

--
-- Indexes for table `role_permissions`
--
ALTER TABLE `role_permissions`
  ADD PRIMARY KEY (`role_id`,`permission_id`),
  ADD KEY `permission_id` (`permission_id`,`scope`);

--
-- Indexes for table `role_templates`
--
ALTER TABLE `role_templates`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `role_key` (`role_key`),
  ADD UNIQUE KEY `id` (`id`,`scope`);

--
-- Indexes for table `role_template_permissions`
--
ALTER TABLE `role_template_permissions`
  ADD PRIMARY KEY (`template_id`,`permission_id`),
  ADD KEY `template_id` (`template_id`,`scope`),
  ADD KEY `permission_id` (`permission_id`,`scope`);

--
-- Indexes for table `users`
--
ALTER TABLE `users`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `email` (`email`),
  ADD UNIQUE KEY `auth_subject` (`auth_subject`);

--
-- Indexes for table `user_platform_roles`
--
ALTER TABLE `user_platform_roles`
  ADD PRIMARY KEY (`user_id`,`role_id`),
  ADD KEY `role_id` (`role_id`);

--
-- AUTO_INCREMENT for dumped tables
--

--
-- AUTO_INCREMENT for table `audit_logs`
--
ALTER TABLE `audit_logs`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `organizations`
--
ALTER TABLE `organizations`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `permissions`
--
ALTER TABLE `permissions`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=107;

--
-- AUTO_INCREMENT for table `platform_roles`
--
ALTER TABLE `platform_roles`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- AUTO_INCREMENT for table `roles`
--
ALTER TABLE `roles`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `role_templates`
--
ALTER TABLE `role_templates`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=9;

--
-- AUTO_INCREMENT for table `users`
--
ALTER TABLE `users`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- Constraints for dumped tables
--

--
-- Constraints for table `audit_logs`
--
ALTER TABLE `audit_logs`
  ADD CONSTRAINT `audit_logs_ibfk_1` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  ADD CONSTRAINT `audit_logs_ibfk_2` FOREIGN KEY (`actor_user_id`) REFERENCES `users` (`id`);

--
-- Constraints for table `organization_members`
--
ALTER TABLE `organization_members`
  ADD CONSTRAINT `organization_members_ibfk_1` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  ADD CONSTRAINT `organization_members_ibfk_2` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`);

--
-- Constraints for table `organization_member_roles`
--
ALTER TABLE `organization_member_roles`
  ADD CONSTRAINT `organization_member_roles_ibfk_1` FOREIGN KEY (`organization_id`,`user_id`) REFERENCES `organization_members` (`organization_id`, `user_id`) ON DELETE CASCADE,
  ADD CONSTRAINT `organization_member_roles_ibfk_2` FOREIGN KEY (`organization_id`,`role_id`) REFERENCES `roles` (`organization_id`, `id`) ON DELETE CASCADE;

--
-- Constraints for table `platform_role_permissions`
--
ALTER TABLE `platform_role_permissions`
  ADD CONSTRAINT `platform_role_permissions_ibfk_1` FOREIGN KEY (`role_id`) REFERENCES `platform_roles` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `platform_role_permissions_ibfk_2` FOREIGN KEY (`permission_id`,`scope`) REFERENCES `permissions` (`id`, `scope`);

--
-- Constraints for table `roles`
--
ALTER TABLE `roles`
  ADD CONSTRAINT `roles_ibfk_1` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`);

--
-- Constraints for table `role_permissions`
--
ALTER TABLE `role_permissions`
  ADD CONSTRAINT `role_permissions_ibfk_1` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `role_permissions_ibfk_2` FOREIGN KEY (`permission_id`,`scope`) REFERENCES `permissions` (`id`, `scope`);

--
-- Constraints for table `role_template_permissions`
--
ALTER TABLE `role_template_permissions`
  ADD CONSTRAINT `role_template_permissions_ibfk_1` FOREIGN KEY (`template_id`,`scope`) REFERENCES `role_templates` (`id`, `scope`),
  ADD CONSTRAINT `role_template_permissions_ibfk_2` FOREIGN KEY (`permission_id`,`scope`) REFERENCES `permissions` (`id`, `scope`);

--
-- Constraints for table `user_platform_roles`
--
ALTER TABLE `user_platform_roles`
  ADD CONSTRAINT `user_platform_roles_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `user_platform_roles_ibfk_2` FOREIGN KEY (`role_id`) REFERENCES `platform_roles` (`id`) ON DELETE CASCADE;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
