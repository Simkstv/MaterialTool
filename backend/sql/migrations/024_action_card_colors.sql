-- Align the persisted action card colors with the frontend and API allowlists.
ALTER TABLE actions
    DROP CONSTRAINT IF EXISTS ck_action_color,
    ADD CONSTRAINT ck_action_color CHECK (color IN ('indigo', 'mint', 'amber', 'yellow', 'blue', 'rose', 'cosmos', 'ember', 'holo'));
