SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS platform_branding (
  id TINYINT UNSIGNED NOT NULL,
  login_svg MEDIUMTEXT NULL,
  favicon_svg MEDIUMTEXT NULL,
  revision INT UNSIGNED NOT NULL DEFAULT 1,
  updated_at DATETIME(6) NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO platform_branding (id) VALUES (1);
