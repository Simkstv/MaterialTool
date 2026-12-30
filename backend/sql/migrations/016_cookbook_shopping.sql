-- Cookbook recipes, custom ingredient catalog, and organization-scoped shopping lists.
-- Composite foreign keys prevent cross-organization references across all child tables.
CREATE TABLE IF NOT EXISTS recipes (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(150) NOT NULL,
    category VARCHAR(40) NOT NULL,
    diet_form VARCHAR(40) NOT NULL,
    tags_json LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(tags_json)),
    portions INT UNSIGNED NOT NULL DEFAULT 10,
    image_data_url MEDIUMTEXT DEFAULT NULL,
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    created_by BIGINT UNSIGNED DEFAULT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    archived_at DATETIME(6) DEFAULT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_recipes_organization (organization_id, id),
    KEY idx_recipes_active (organization_id, archived_at, name),
    CONSTRAINT ck_recipes_category CHECK (
        category IN ('Frühstück', 'Vorspeise', 'Hauptgericht', 'Beilage', 'Dessert', 'Snack')
    ),
    CONSTRAINT ck_recipes_diet_form CHECK (
        diet_form IN ('Vegan', 'Vegetarisch', 'Mit Fleisch', 'Mit Fisch')
    ),
    CONSTRAINT ck_recipes_portions CHECK (portions > 0 AND portions <= 10000),
    CONSTRAINT fk_recipes_organization FOREIGN KEY (organization_id)
        REFERENCES organizations(id) ON DELETE RESTRICT,
    CONSTRAINT fk_recipes_created_by FOREIGN KEY (created_by)
        REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS recipe_ingredients (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    recipe_id BIGINT UNSIGNED NOT NULL,
    position INT UNSIGNED NOT NULL,
    name VARCHAR(150) NOT NULL,
    amount VARCHAR(60) NOT NULL,
    category VARCHAR(80) NOT NULL,
    ingredient_type VARCHAR(40) DEFAULT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_recipe_ingredients_position (organization_id, recipe_id, position),
    KEY idx_recipe_ingredients_recipe (organization_id, recipe_id),
    CONSTRAINT fk_recipe_ingredients_recipe FOREIGN KEY (organization_id, recipe_id)
        REFERENCES recipes(organization_id, id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS recipe_steps (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    recipe_id BIGINT UNSIGNED NOT NULL,
    position INT UNSIGNED NOT NULL,
    title VARCHAR(150) NOT NULL,
    ingredient_count INT UNSIGNED NOT NULL DEFAULT 0,
    lines_json LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(lines_json)),
    PRIMARY KEY (id),
    UNIQUE KEY uq_recipe_steps_position (organization_id, recipe_id, position),
    KEY idx_recipe_steps_recipe (organization_id, recipe_id),
    CONSTRAINT fk_recipe_steps_recipe FOREIGN KEY (organization_id, recipe_id)
        REFERENCES recipes(organization_id, id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS custom_ingredients (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(150) NOT NULL,
    normalized_name VARCHAR(150) NOT NULL,
    default_unit VARCHAR(30) NOT NULL,
    category VARCHAR(80) NOT NULL,
    default_type VARCHAR(40) NOT NULL,
    created_by BIGINT UNSIGNED DEFAULT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_custom_ingredients_organization (organization_id, id),
    UNIQUE KEY uq_custom_ingredients_org_name (organization_id, normalized_name),
    KEY idx_custom_ingredients_updated (organization_id, updated_at),
    CONSTRAINT fk_custom_ingredients_organization FOREIGN KEY (organization_id)
        REFERENCES organizations(id) ON DELETE RESTRICT,
    CONSTRAINT fk_custom_ingredients_created_by FOREIGN KEY (created_by)
        REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS shopping_lists (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    action_key VARCHAR(100) NOT NULL,
    recipe_entry_keys_json LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(recipe_entry_keys_json)),
    portion_overrides_json LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(portion_overrides_json)),
    hidden_ingredient_keys_json LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(hidden_ingredient_keys_json)),
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    created_by BIGINT UNSIGNED DEFAULT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    archived_at DATETIME(6) DEFAULT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_shopping_lists_organization (organization_id, id),
    KEY idx_shopping_lists_active (organization_id, action_key, archived_at),
    CONSTRAINT fk_shopping_lists_organization FOREIGN KEY (organization_id)
        REFERENCES organizations(id) ON DELETE RESTRICT,
    CONSTRAINT fk_shopping_lists_created_by FOREIGN KEY (created_by)
        REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS shopping_list_items (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    shopping_list_id BIGINT UNSIGNED NOT NULL,
    item_key VARCHAR(255) NOT NULL,
    is_custom BOOLEAN NOT NULL DEFAULT FALSE,
    name VARCHAR(150) NOT NULL DEFAULT '',
    amount VARCHAR(60) NOT NULL DEFAULT '',
    category VARCHAR(80) NOT NULL DEFAULT '',
    is_checked BOOLEAN NOT NULL DEFAULT FALSE,
    position INT UNSIGNED NOT NULL DEFAULT 0,
    checked_by BIGINT UNSIGNED DEFAULT NULL,
    checked_at DATETIME(6) DEFAULT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_shopping_list_item_organization (organization_id, id),
    UNIQUE KEY uq_shopping_list_item_key (organization_id, shopping_list_id, item_key),
    KEY idx_shopping_list_items_list (organization_id, shopping_list_id, is_custom, position),
    CONSTRAINT fk_shopping_list_items_list FOREIGN KEY (organization_id, shopping_list_id)
        REFERENCES shopping_lists(organization_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_shopping_list_items_checked_by FOREIGN KEY (checked_by)
        REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
