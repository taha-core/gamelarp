-- Changes to the catalog made on the site. catalog.json stays the starting point; a row here wins
-- over the game with the same slug, or adds a new one.
CREATE TABLE IF NOT EXISTS catalog_games (
    slug       VARCHAR(80) NOT NULL,
    -- DRAFT (only staff see it), PUBLISHED or ARCHIVED
    state      VARCHAR(9)  NOT NULL,
    -- The whole game as JSON, in catalog.json's format. Empty: archived without other changes.
    content    MEDIUMTEXT  NULL,
    -- Edits to a published game wait here until they are published.
    draft      MEDIUMTEXT  NULL,
    revision   INT         NOT NULL DEFAULT 1,
    updated_by BIGINT      NULL,
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (slug)
);

CREATE TABLE IF NOT EXISTS slug_aliases (
    old_slug   VARCHAR(80) NOT NULL,
    slug       VARCHAR(80) NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (old_slug)
);

CREATE TABLE IF NOT EXISTS media (
    name       VARCHAR(80) NOT NULL,
    owner_id   BIGINT      NULL,
    kind       VARCHAR(10) NOT NULL,
    width      INT         NOT NULL,
    height     INT         NOT NULL,
    bytes      BIGINT      NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (name),
    INDEX idx_media_owner (owner_id),
    CONSTRAINT fk_media_owner FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE SET NULL
);

-- Homepage choices (featured games, order of the lists, sections switched off), as JSON.
CREATE TABLE IF NOT EXISTS site_content (
    name       VARCHAR(40) NOT NULL,
    content    MEDIUMTEXT  NOT NULL,
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (name)
);

CREATE TABLE IF NOT EXISTS announcements (
    id         BIGINT       NOT NULL AUTO_INCREMENT,
    text       VARCHAR(200) NOT NULL,
    link       VARCHAR(200) NULL,
    starts_at  DATETIME(6)  NOT NULL,
    ends_at    DATETIME(6)  NOT NULL,
    created_at DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id)
);

-- What staff did, to what and why. Never the content of private messages or notes.
CREATE TABLE IF NOT EXISTS audit_log (
    id          BIGINT       NOT NULL AUTO_INCREMENT,
    actor_id    BIGINT       NULL,
    action      VARCHAR(40)  NOT NULL,
    target_type VARCHAR(12)  NOT NULL,
    target_id   VARCHAR(80)  NOT NULL,
    reason      VARCHAR(300) NULL,
    created_at  DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id)
);

-- Which accounts were around on which day. Starts on the day of this upgrade.
CREATE TABLE IF NOT EXISTS daily_active (
    active_on DATE   NOT NULL,
    user_id   BIGINT NOT NULL,
    PRIMARY KEY (active_on, user_id),
    CONSTRAINT fk_active_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);
