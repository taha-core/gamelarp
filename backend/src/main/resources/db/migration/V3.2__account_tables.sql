-- Links sent by email. Only a hash is stored, each works once, and all of them run out.
CREATE TABLE IF NOT EXISTS account_tokens (
    id         BIGINT       NOT NULL AUTO_INCREMENT,
    user_id    BIGINT       NOT NULL,
    kind       VARCHAR(12)  NOT NULL,
    token_hash VARCHAR(64)  NOT NULL,
    new_email  VARCHAR(120) NULL,
    expires_at DATETIME(6)  NOT NULL,
    used_at    DATETIME(6)  NULL,
    created_at DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    INDEX idx_token_user (user_id, kind),
    CONSTRAINT uk_token_hash UNIQUE (token_hash),
    CONSTRAINT fk_token_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS recovery_codes (
    id        BIGINT      NOT NULL AUTO_INCREMENT,
    user_id   BIGINT      NOT NULL,
    code_hash VARCHAR(64) NOT NULL,
    used_at   DATETIME(6) NULL,
    PRIMARY KEY (id),
    INDEX idx_recovery_user (user_id),
    CONSTRAINT fk_recovery_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- Old names keep leading to the player who had them.
CREATE TABLE IF NOT EXISTS username_history (
    username   VARCHAR(20) NOT NULL,
    user_id    BIGINT      NOT NULL,
    changed_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (username),
    INDEX idx_username_user (user_id),
    CONSTRAINT fk_username_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- Empty theme, motion, timezone: the player has not chosen, so the device decides.
CREATE TABLE IF NOT EXISTS user_settings (
    user_id               BIGINT       NOT NULL,
    theme                 VARCHAR(6)   NULL,
    motion                VARCHAR(3)   NULL,
    timezone              VARCHAR(40)  NULL,
    region                VARCHAR(2)   NULL,
    currency              VARCHAR(3)   NULL,
    profile_visibility    VARCHAR(8)   NOT NULL DEFAULT 'PRIVATE',
    activity_visibility   VARCHAR(8)   NOT NULL DEFAULT 'PRIVATE',
    collection_visibility VARCHAR(8)   NOT NULL DEFAULT 'PRIVATE',
    leaderboard           BOOLEAN      NOT NULL DEFAULT FALSE,
    -- Notification categories the player switched off, and the ones they also want by email.
    muted_categories      VARCHAR(200) NOT NULL DEFAULT '',
    email_categories      VARCHAR(200) NOT NULL DEFAULT '',
    -- Answers to "What should I play next?", as JSON.
    pick_prefs            VARCHAR(2000) NULL,
    updated_at            DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (user_id),
    CONSTRAINT fk_settings_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS hardware_profiles (
    user_id    BIGINT       NOT NULL,
    os         VARCHAR(60)  NULL,
    cpu        VARCHAR(100) NULL,
    gpu        VARCHAR(100) NULL,
    ram_gb     INT          NULL,
    vram_gb    INT          NULL,
    storage_gb INT          NULL,
    updated_at DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (user_id),
    CONSTRAINT fk_hardware_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- Answers to suggestions: HIDE never shows the game again, LESS shows fewer like it.
CREATE TABLE IF NOT EXISTS pick_feedback (
    user_id    BIGINT      NOT NULL,
    game_slug  VARCHAR(80) NOT NULL,
    kind       VARCHAR(4)  NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (user_id, game_slug),
    CONSTRAINT fk_feedback_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notifications (
    id         BIGINT       NOT NULL AUTO_INCREMENT,
    user_id    BIGINT       NOT NULL,
    category   VARCHAR(12)  NOT NULL,
    -- One notice per event, however often the event is processed.
    dedupe_key VARCHAR(120) NOT NULL,
    text       VARCHAR(300) NOT NULL,
    link       VARCHAR(200) NULL,
    created_at DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    read_at    DATETIME(6)  NULL,
    PRIMARY KEY (id),
    INDEX idx_notification_user (user_id, id),
    CONSTRAINT uk_notification UNIQUE (user_id, dedupe_key),
    CONSTRAINT fk_notification_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- Pages a player chose to share by link (a yearly recap): a fixed copy of what they approved.
CREATE TABLE IF NOT EXISTS shared_pages (
    id         BIGINT      NOT NULL AUTO_INCREMENT,
    user_id    BIGINT      NOT NULL,
    kind       VARCHAR(20) NOT NULL,
    token      VARCHAR(43) NOT NULL,
    content    MEDIUMTEXT  NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    CONSTRAINT uk_shared_token UNIQUE (token),
    CONSTRAINT uk_shared_kind UNIQUE (user_id, kind),
    CONSTRAINT fk_shared_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);
