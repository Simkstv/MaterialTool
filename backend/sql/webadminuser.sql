START TRANSACTION;

INSERT INTO users (
    firstname,
    lastname,
    email,
    is_active
) VALUES (
    'Web',
    'Admin',
    'webadmin@admin.de',
    TRUE
);

SET @user_id = LAST_INSERT_ID();

INSERT INTO user_platform_roles (
    user_id,
    role_id
)
SELECT
    @user_id,
    id
FROM platform_roles
WHERE role_key = 'PlatformAdmin';

COMMIT;


ALTER TABLE users
ADD COLUMN password_hash VARCHAR(512) NULL
AFTER email;