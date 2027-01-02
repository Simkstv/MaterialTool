-- Ebene „Bundeslager/-aktion“ für Aktionen zulassen, passend zu Frontend und API.
SET NAMES utf8mb4;

ALTER TABLE actions
    DROP CONSTRAINT IF EXISTS ck_action_scope,
    ADD CONSTRAINT ck_action_scope CHECK (
        scope IN ('Stamm', 'Wös', 'Jupfis', 'Pfadis', 'Rover', 'Leiter', 'Diözese', 'Bundeslager/-aktion', 'International')
    );
