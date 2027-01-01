SET NAMES utf8mb4;

-- Modules per action, responsibilities of workgroups, state of automatic tasks and
-- the last time someone opened the news. Only adds things. Safe to run again.

-- 1) Modules an action uses. Existing actions keep all of them.
ALTER TABLE actions
  ADD COLUMN IF NOT EXISTS module_planner BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS module_shopping BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS module_material BOOLEAN NOT NULL DEFAULT TRUE;

-- 2) What a workgroup takes care of. NULL: nothing in particular, its tasks go to the AK Leitung.
ALTER TABLE action_workgroups
  ADD COLUMN IF NOT EXISTS responsibility VARCHAR(20) NULL AFTER kind;
ALTER TABLE action_workgroups
  DROP CONSTRAINT IF EXISTS ck_action_workgroup_responsibility;
ALTER TABLE action_workgroups
  ADD CONSTRAINT ck_action_workgroup_responsibility
    CHECK (responsibility IS NULL OR responsibility IN ('program', 'kitchen', 'material'));

UPDATE action_workgroups
SET responsibility = CASE
  WHEN name IN ('Küche', 'AK Küche', 'AK-Küche') THEN 'kitchen'
  WHEN name IN ('Programm', 'AK Programm', 'AK-Programm') THEN 'program'
  ELSE 'material'
END
WHERE kind = 'custom' AND responsibility IS NULL
  AND name IN (
    'Küche', 'AK Küche', 'AK-Küche',
    'Programm', 'AK Programm', 'AK-Programm',
    'Material', 'AK Material', 'AK-Material'
  );

-- 3) Tasks may belong to a workgroup. The API checks that both belong to the same action.
ALTER TABLE action_tasks
  ADD COLUMN IF NOT EXISTS workgroup_id BIGINT UNSIGNED NULL AFTER assigned_user_id;
ALTER TABLE action_tasks
  ADD KEY IF NOT EXISTS idx_action_tasks_workgroup (workgroup_id);
ALTER TABLE action_tasks
  DROP FOREIGN KEY IF EXISTS fk_action_task_workgroup;
ALTER TABLE action_tasks
  ADD CONSTRAINT fk_action_task_workgroup FOREIGN KEY (workgroup_id)
    REFERENCES action_workgroups(id) ON DELETE SET NULL;

-- 4) Automatic tasks are computed. Only what people set by hand is stored.
CREATE TABLE IF NOT EXISTS action_task_states (
    organization_id BIGINT UNSIGNED NOT NULL,
    action_id BIGINT UNSIGNED NOT NULL,
    task_key VARCHAR(30) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    status VARCHAR(20) NOT NULL,
    fingerprint CHAR(64) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
    set_by_user_id BIGINT UNSIGNED DEFAULT NULL,
    set_at DATETIME(6) NOT NULL,
    PRIMARY KEY (organization_id, action_id, task_key),
    KEY idx_action_task_states_user (set_by_user_id),
    CONSTRAINT ck_action_task_state_status CHECK (status IN ('done', 'not_needed')),
    CONSTRAINT fk_action_task_state_action FOREIGN KEY (organization_id, action_id)
        REFERENCES actions(organization_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_action_task_state_user FOREIGN KEY (set_by_user_id)
        REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Actions that were over before this feature existed do not ask for their material any more.
INSERT IGNORE INTO action_task_states (organization_id, action_id, task_key, status, set_at)
SELECT organization_id, id, 'return', 'not_needed', UTC_TIMESTAMP(6)
FROM actions
WHERE end_date < '2026-12-25';

-- 5) News that arrived after this time are new.
CREATE TABLE IF NOT EXISTS organization_news_reads (
    organization_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    last_seen_at DATETIME(6) NOT NULL,
    PRIMARY KEY (organization_id, user_id),
    KEY idx_organization_news_reads_user (user_id),
    CONSTRAINT fk_news_read_organization FOREIGN KEY (organization_id)
        REFERENCES organizations(id) ON DELETE CASCADE,
    CONSTRAINT fk_news_read_user FOREIGN KEY (user_id)
        REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
