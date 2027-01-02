-- Sicherheit 2.0: Freigaben für fremde Organisationen, Bestätigung des Admin-Hinweises
-- und Manipulationsschutz für Freigaben und Protokoll.
-- Trigger anlegen darf nur ein Administratorkonto. Das Anwendungskonto hat keine
-- TRIGGER-Berechtigung und kann den Schutz deshalb nicht entfernen.
SET NAMES utf8mb4;

-- Zeitpunkte in UTC.
CREATE TABLE IF NOT EXISTS organization_access_grants (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    reason VARCHAR(500) NOT NULL,
    created_at DATETIME(6) NOT NULL,
    expires_at DATETIME(6) NOT NULL,
    ended_at DATETIME(6) DEFAULT NULL,
    PRIMARY KEY (id),
    KEY ix_organization_access_grants_active (user_id, organization_id, expires_at),
    KEY ix_organization_access_grants_history (organization_id, id),
    CONSTRAINT fk_organization_access_grants_organization FOREIGN KEY (organization_id)
        REFERENCES organizations(id),
    CONSTRAINT fk_organization_access_grants_user FOREIGN KEY (user_id)
        REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS admin_notice_acknowledgements (
    user_id BIGINT UNSIGNED NOT NULL,
    revision INT UNSIGNED NOT NULL,
    acknowledged_at DATETIME(6) NOT NULL,
    PRIMARY KEY (user_id, revision),
    CONSTRAINT fk_admin_notice_acknowledgements_user FOREIGN KEY (user_id)
        REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE platform_legal_documents
    DROP CONSTRAINT IF EXISTS ck_platform_legal_document_key;
ALTER TABLE platform_legal_documents
    ADD CONSTRAINT ck_platform_legal_document_key
        CHECK (document_key IN ('datenschutz', 'nutzungsbedingungen', 'impressum', 'admin-hinweis'));

-- Existing texts are never overwritten when the migration runs again.
INSERT INTO platform_legal_documents (document_key, body) VALUES
('admin-hinweis', '> Vorläufiger Entwurf – vor dem Produktivbetrieb datenschutzrechtlich prüfen.

Als Administrator siehst du personenbezogene Daten anderer Menschen, auch von Kindern und Jugendlichen.

- Nutze diese Daten nur für deine Verwaltungsaufgaben.
- Gib Daten und Zugangsdaten nicht an Unbefugte weiter.
- Greife nur auf andere Organisationen zu, wenn es einen konkreten Anlass gibt.
- Melde Sicherheitsvorfälle sofort den Verantwortlichen.

Zugriffe auf fremde Organisationen werden mit Grund protokolliert und den dortigen Administratoren angezeigt.')
ON DUPLICATE KEY UPDATE document_key = VALUES(document_key);

-- Aufbewahrung: Zugriffsdaten 12 Monate, IPs fehlgeschlagener Logins 30 Tage.
-- BINARY, weil die Sortierfolge sonst Groß-/Kleinschreibung und Leerzeichen am Ende übersieht.
-- SYSDATE statt CURRENT_TIMESTAMP und UTC_TIMESTAMP, weil diese beiden der Sitzungsvariable
-- „timestamp“ folgen und sich damit jede Frist umgehen ließe. Die Serveroption
-- --sysdate-is-now macht diesen Schutz wieder zunichte.
DELIMITER $$

-- Erlaubt ist nur das Entfernen der IP (AuditLogRepository.DeleteExpiredClientIpsAsync).
-- audit_logs.created_at wird in der Zeitzone der Sitzung verglichen, deshalb kann sich
-- die Grenze hier und beim Löschen um bis zu etwa einen Tag verschieben.
CREATE OR REPLACE TRIGGER trg_audit_logs_before_update
BEFORE UPDATE ON audit_logs FOR EACH ROW
BEGIN
  IF NOT (
    OLD.organization_id IS NULL
    AND OLD.action IN ('Auth.login.failed', 'Auth.login.throttled')
    AND OLD.details IS NOT NULL AND NEW.details IS NULL
    AND OLD.created_at < SYSDATE(6) - INTERVAL 30 DAY
    AND NEW.id = OLD.id
    AND NEW.organization_id <=> OLD.organization_id
    AND NEW.actor_user_id <=> OLD.actor_user_id
    AND BINARY NEW.action = BINARY OLD.action
    AND BINARY NEW.target_type <=> BINARY OLD.target_type
    AND BINARY NEW.target_id <=> BINARY OLD.target_id
    AND NEW.created_at = OLD.created_at
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Audit log entries cannot be changed';
  END IF;
END$$

CREATE OR REPLACE TRIGGER trg_audit_logs_before_delete
BEFORE DELETE ON audit_logs FOR EACH ROW
BEGIN
  IF NOT (
    OLD.action LIKE 'OrganizationAccess.%'
    AND OLD.created_at < SYSDATE(6) - INTERVAL 12 MONTH
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Audit log entries cannot be deleted';
  END IF;
END$$

-- Eine Freigabe lässt sich nur einmal beenden.
CREATE OR REPLACE TRIGGER trg_organization_access_grants_before_update
BEFORE UPDATE ON organization_access_grants FOR EACH ROW
BEGIN
  IF NOT (
    NEW.id = OLD.id
    AND NEW.organization_id = OLD.organization_id
    AND NEW.user_id = OLD.user_id
    AND BINARY NEW.reason = BINARY OLD.reason
    AND NEW.created_at = OLD.created_at
    AND NEW.expires_at = OLD.expires_at
    AND (OLD.ended_at IS NULL OR NEW.ended_at <=> OLD.ended_at)
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Access grants can only be ended once';
  END IF;
END$$

CREATE OR REPLACE TRIGGER trg_organization_access_grants_before_delete
BEFORE DELETE ON organization_access_grants FOR EACH ROW
BEGIN
  -- SYSDATE in UTC: Der Abstand der beiden anderen Uhren ist nur die Zeitzone der Sitzung.
  IF NOT (OLD.created_at < SYSDATE(6)
      + INTERVAL TIMESTAMPDIFF(MICROSECOND, CURRENT_TIMESTAMP(6), UTC_TIMESTAMP(6)) MICROSECOND
      - INTERVAL 12 MONTH) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Access grants are retained for 12 months';
  END IF;
END$$

DELIMITER ;
