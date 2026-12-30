-- Extend action_attachments to support external links alongside binary file uploads.
-- File rows keep content/sha256_hex/byte_size (1..5 MB) with external_url NULL.
-- Link rows store external_url (and optional thumbnail_url) with binary columns NULL.

ALTER TABLE action_attachments
    ADD COLUMN IF NOT EXISTS kind VARCHAR(10) NOT NULL DEFAULT 'file' AFTER uploaded_by_user_id,
    ADD COLUMN IF NOT EXISTS external_url VARCHAR(2000) DEFAULT NULL AFTER sha256_hex,
    ADD COLUMN IF NOT EXISTS thumbnail_url VARCHAR(2000) DEFAULT NULL AFTER external_url,
    MODIFY COLUMN byte_size INT UNSIGNED DEFAULT NULL,
    MODIFY COLUMN sha256_hex CHAR(64) DEFAULT NULL,
    MODIFY COLUMN content MEDIUMBLOB DEFAULT NULL,
    DROP CONSTRAINT IF EXISTS ck_action_attachment_size;

ALTER TABLE action_attachments
    ADD CONSTRAINT ck_action_attachment_kind_xor CHECK (
        (
            kind = 'file'
            AND content IS NOT NULL
            AND sha256_hex IS NOT NULL
            AND byte_size IS NOT NULL
            AND byte_size > 0
            AND byte_size <= 5242880
            AND external_url IS NULL
        )
        OR (
            kind = 'link'
            AND external_url IS NOT NULL
            AND content IS NULL
            AND sha256_hex IS NULL
            AND byte_size IS NULL
        )
    );
