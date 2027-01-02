-- Automatische Aufgaben lassen sich auch von Hand wieder öffnen, wenn das System falsch liegt.
SET NAMES utf8mb4;

ALTER TABLE action_task_states
    DROP CONSTRAINT IF EXISTS ck_action_task_state_status,
    ADD CONSTRAINT ck_action_task_state_status CHECK (status IN ('done', 'open', 'not_needed'));
