CREATE TABLE IF NOT EXISTS connections (
    id              BIGINT        NOT NULL AUTO_INCREMENT,
    user_id         BIGINT        NOT NULL,
    provider        VARCHAR(10)   NOT NULL,
    external_id     VARCHAR(100)  NOT NULL,
    display_name    VARCHAR(100)  NULL,
    -- No logins or tokens of the provider are kept. CONNECTED or PRIVATE (the provider hides the data).
    state           VARCHAR(10)   NOT NULL DEFAULT 'CONNECTED',
    show_on_profile BOOLEAN       NOT NULL DEFAULT FALSE,
    auto_sync       BOOLEAN       NOT NULL DEFAULT FALSE,
    -- True once the player has seen what an import would do and said yes.
    importing       BOOLEAN       NOT NULL DEFAULT FALSE,
    -- The status new games get, for played and unplayed ones. Empty: they aren't added.
    played_as       VARCHAR(30)   NULL,
    unplayed_as     VARCHAR(30)   NULL,
    -- Slugs the player left out, separated by commas.
    skipped         TEXT          NULL,
    last_success_at DATETIME(6)   NULL,
    last_error      VARCHAR(300)  NULL,
    created_at      DATETIME(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    CONSTRAINT uk_connection_user UNIQUE (user_id, provider),
    CONSTRAINT uk_connection_external UNIQUE (provider, external_id),
    CONSTRAINT fk_connection_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- At most one waiting or running job per connection: the slot is empty once a job is done.
CREATE TABLE IF NOT EXISTS sync_jobs (
    id            BIGINT       NOT NULL AUTO_INCREMENT,
    connection_id BIGINT       NOT NULL,
    slot          BOOLEAN      NULL DEFAULT TRUE,
    state         VARCHAR(8)   NOT NULL DEFAULT 'WAITING',
    attempts      INT          NOT NULL DEFAULT 0,
    run_after     DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    result        VARCHAR(500) NULL,
    created_at    DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    finished_at   DATETIME(6)  NULL,
    PRIMARY KEY (id),
    INDEX idx_job_ready (state, run_after),
    CONSTRAINT uk_job_slot UNIQUE (connection_id, slot),
    CONSTRAINT fk_job_connection FOREIGN KEY (connection_id) REFERENCES connections (id) ON DELETE CASCADE
);

-- Which game a provider's id stands for. MATCHED, REVIEW (staff decide) or IGNORED (not a game here).
CREATE TABLE IF NOT EXISTS provider_games (
    provider    VARCHAR(10)  NOT NULL,
    external_id VARCHAR(100) NOT NULL,
    title       VARCHAR(200) NOT NULL,
    game_slug   VARCHAR(80)  NULL,
    state       VARCHAR(8)   NOT NULL DEFAULT 'REVIEW',
    updated_at  DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (provider, external_id)
);

-- What each account reported last, so a sync only acts on what changed.
CREATE TABLE IF NOT EXISTS connection_games (
    connection_id  BIGINT       NOT NULL,
    external_id    VARCHAR(100) NOT NULL,
    game_slug      VARCHAR(80)  NOT NULL,
    minutes        INT          NOT NULL DEFAULT 0,
    last_played_at DATETIME(6)  NULL,
    -- Empty while the achievements of this game still have to be fetched.
    achievements_at DATETIME(6) NULL,
    synced_at      DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (connection_id, external_id),
    CONSTRAINT fk_connection_game FOREIGN KEY (connection_id) REFERENCES connections (id) ON DELETE CASCADE
);
