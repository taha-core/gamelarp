-- One row per time a game was played through; a second run that isn't completed is a replay.
-- Days are the player's own calendar days. A completion without one has no known date.
CREATE TABLE IF NOT EXISTS playthroughs (
    id           BIGINT      NOT NULL AUTO_INCREMENT,
    entry_id     BIGINT      NOT NULL,
    run          INT         NOT NULL,
    completed    BOOLEAN     NOT NULL DEFAULT FALSE,
    -- MAIN: finished the main game. FULL: everything the player set out to do (100%).
    kind         VARCHAR(4)  NULL,
    started_on   DATE        NULL,
    completed_on DATE        NULL,
    source       VARCHAR(10) NOT NULL DEFAULT 'PLAYER',
    PRIMARY KEY (id),
    CONSTRAINT uk_playthrough_run UNIQUE (entry_id, run),
    CONSTRAINT fk_playthrough_entry FOREIGN KEY (entry_id) REFERENCES library_entries (id) ON DELETE CASCADE
);

-- Time played on a known day.
CREATE TABLE IF NOT EXISTS play_sessions (
    id         BIGINT       NOT NULL AUTO_INCREMENT,
    entry_id   BIGINT       NOT NULL,
    played_on  DATE         NOT NULL,
    minutes    INT          NOT NULL,
    note       VARCHAR(200) NULL,
    source     VARCHAR(10)  NOT NULL DEFAULT 'PLAYER',
    -- The same line of the same import file always has the same key, so it is stored once.
    import_key VARCHAR(100) NULL,
    created_at DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    INDEX idx_session_day (entry_id, played_on),
    CONSTRAINT uk_session_import UNIQUE (entry_id, import_key),
    CONSTRAINT fk_session_entry FOREIGN KEY (entry_id) REFERENCES library_entries (id) ON DELETE CASCADE,
    CONSTRAINT chk_session_minutes CHECK (minutes BETWEEN 1 AND 1440)
);

-- What happened in a library: status changes, completions and imports. Never holds notes.
CREATE TABLE IF NOT EXISTS library_events (
    id         BIGINT       NOT NULL AUTO_INCREMENT,
    user_id    BIGINT       NOT NULL,
    game_slug  VARCHAR(80)  NULL,
    kind       VARCHAR(20)  NOT NULL,
    detail     VARCHAR(200) NULL,
    created_at DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    INDEX idx_event_user (user_id, created_at),
    CONSTRAINT fk_event_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- How a player feels about a game and whether they own it, apart from their progress in it.
CREATE TABLE IF NOT EXISTS game_marks (
    user_id    BIGINT      NOT NULL,
    game_slug  VARCHAR(80) NOT NULL,
    favourite  BOOLEAN     NOT NULL DEFAULT FALSE,
    wishlist   BOOLEAN     NOT NULL DEFAULT FALSE,
    -- Empty means the player has not said.
    owned      BOOLEAN     NULL,
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (user_id, game_slug),
    CONSTRAINT fk_mark_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tags (
    id         BIGINT      NOT NULL AUTO_INCREMENT,
    user_id    BIGINT      NOT NULL,
    name       VARCHAR(30) NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    CONSTRAINT uk_tag_name UNIQUE (user_id, name),
    CONSTRAINT fk_tag_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS game_tags (
    tag_id    BIGINT      NOT NULL,
    game_slug VARCHAR(80) NOT NULL,
    PRIMARY KEY (tag_id, game_slug),
    CONSTRAINT fk_game_tag FOREIGN KEY (tag_id) REFERENCES tags (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS collections (
    id          BIGINT       NOT NULL AUTO_INCREMENT,
    user_id     BIGINT       NOT NULL,
    name        VARCHAR(60)  NOT NULL,
    description VARCHAR(500) NULL,
    cover_slug  VARCHAR(80)  NULL,
    -- PRIVATE, FRIENDS or PUBLIC
    visibility  VARCHAR(8)   NOT NULL DEFAULT 'PRIVATE',
    -- The secret part of a share link. Empty: not shared.
    share_token VARCHAR(43)  NULL,
    created_at  DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at  DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    INDEX idx_collection_user (user_id),
    CONSTRAINT uk_collection_token UNIQUE (share_token),
    CONSTRAINT fk_collection_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS collection_items (
    collection_id BIGINT      NOT NULL,
    game_slug     VARCHAR(80) NOT NULL,
    position      INT         NOT NULL,
    added_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (collection_id, game_slug),
    CONSTRAINT fk_item_collection FOREIGN KEY (collection_id) REFERENCES collections (id) ON DELETE CASCADE
);
