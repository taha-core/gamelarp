-- The tables GameLarp had before versioned migrations. A database from that time already has them:
-- IF NOT EXISTS leaves it as it is, and a new database gets them here. Don't edit this file; add
-- the next V<number>__<name>.sql instead (docs/gamelarp-expansion.md, "Database changes").
-- The CHECK constraints repeat the API's validation rules, so bad rows are refused even when
-- they are inserted by hand (for example from MySQL Workbench).

CREATE TABLE IF NOT EXISTS reviews (
    id                BIGINT        NOT NULL AUTO_INCREMENT,
    game_slug         VARCHAR(80)   NOT NULL,
    author_name       VARCHAR(40)   NOT NULL,
    rating            INT           NOT NULL,
    vibe              VARCHAR(20)   NOT NULL,
    hours_played      INT           NULL,
    body              VARCHAR(1200) NOT NULL,
    contains_spoilers BOOLEAN       NOT NULL DEFAULT FALSE,
    -- Set to FALSE to hide a review from the site without deleting it.
    is_published      BOOLEAN       NOT NULL DEFAULT TRUE,
    created_at        DATETIME(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    INDEX idx_reviews_game_created (game_slug, created_at),
    CONSTRAINT chk_reviews_author_name CHECK (CHAR_LENGTH(TRIM(author_name)) BETWEEN 1 AND 40),
    CONSTRAINT chk_reviews_rating CHECK (rating BETWEEN 1 AND 5),
    CONSTRAINT chk_reviews_vibe CHECK (vibe IN ('🔥 Peak', '😭 Emotional', '💀 Brutal', '🥱 Mid')),
    CONSTRAINT chk_reviews_hours CHECK (hours_played IS NULL OR hours_played BETWEEN 0 AND 9999),
    CONSTRAINT chk_reviews_body CHECK (CHAR_LENGTH(TRIM(body)) BETWEEN 20 AND 1200)
);

-- Messages from the contact form. The site can only add rows; read them in MySQL.
CREATE TABLE IF NOT EXISTS contact_messages (
    id         BIGINT        NOT NULL AUTO_INCREMENT,
    name       VARCHAR(100)  NOT NULL,
    email      VARCHAR(200)  NOT NULL,
    message    VARCHAR(4000) NOT NULL,
    created_at DATETIME(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    CONSTRAINT chk_contact_name CHECK (CHAR_LENGTH(TRIM(name)) BETWEEN 1 AND 100),
    CONSTRAINT chk_contact_email CHECK (CHAR_LENGTH(TRIM(email)) BETWEEN 3 AND 200),
    CONSTRAINT chk_contact_message CHECK (CHAR_LENGTH(TRIM(message)) BETWEEN 5 AND 4000)
);

-- Player accounts. Passwords are stored only as one-way hashes ({bcrypt}...).
-- Usernames and emails are unique, ignoring case: the API stores emails in lower case and checks
-- usernames ignoring case, so this holds on TiDB (case-sensitive by default) as well as MySQL.
CREATE TABLE IF NOT EXISTS users (
    id            BIGINT        NOT NULL AUTO_INCREMENT,
    username      VARCHAR(20)   NOT NULL,
    email         VARCHAR(120)  NOT NULL,
    password_hash VARCHAR(100)  NOT NULL,
    created_at    DATETIME(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    CONSTRAINT uk_users_username UNIQUE (username),
    CONSTRAINT uk_users_email UNIQUE (email),
    CONSTRAINT chk_users_username CHECK (CHAR_LENGTH(username) BETWEEN 3 AND 20)
);

-- Each player's personal library: one row per game they track. Deleting a user deletes their library.
CREATE TABLE IF NOT EXISTS library_entries (
    id           BIGINT        NOT NULL AUTO_INCREMENT,
    user_id      BIGINT        NOT NULL,
    game_slug    VARCHAR(80)   NOT NULL,
    status       VARCHAR(20)   NOT NULL,
    hours_played INT           NOT NULL DEFAULT 0,
    notes        VARCHAR(2000) NULL,
    added_at     DATETIME(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at   DATETIME(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    CONSTRAINT uk_library_user_game UNIQUE (user_id, game_slug),
    CONSTRAINT fk_library_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT chk_library_status CHECK (status IN ('CURRENTLY_PLAYING', 'COMPLETED', 'PLAN_TO_PLAY', 'ON_HOLD', 'DROPPED')),
    CONSTRAINT chk_library_hours CHECK (hours_played BETWEEN 0 AND 9999)
);
