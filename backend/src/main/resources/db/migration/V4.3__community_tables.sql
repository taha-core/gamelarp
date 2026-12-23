CREATE TABLE IF NOT EXISTS profiles (
    user_id      BIGINT       NOT NULL,
    bio          VARCHAR(300) NULL,
    avatar       VARCHAR(80)  NULL,
    banner       VARCHAR(80)  NULL,
    title        VARCHAR(40)  NULL,
    show_stats   BOOLEAN      NOT NULL DEFAULT FALSE,
    show_reviews BOOLEAN      NOT NULL DEFAULT TRUE,
    show_badges  BOOLEAN      NOT NULL DEFAULT TRUE,
    -- Badge keys and collection ids the player picked, comma separated, in order.
    showcase     VARCHAR(300) NOT NULL DEFAULT '',
    collections  VARCHAR(300) NOT NULL DEFAULT '',
    updated_at   DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (user_id),
    CONSTRAINT fk_profile_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- Following is one way and needs no answer.
CREATE TABLE IF NOT EXISTS follows (
    follower_id BIGINT      NOT NULL,
    followed_id BIGINT      NOT NULL,
    created_at  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (follower_id, followed_id),
    INDEX idx_followed (followed_id),
    CONSTRAINT fk_follower FOREIGN KEY (follower_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_followed FOREIGN KEY (followed_id) REFERENCES users (id) ON DELETE CASCADE
);

-- Friendship is mutual. One row per pair, the lower id first, so two requests can't cross.
CREATE TABLE IF NOT EXISTS friendships (
    low_id       BIGINT       NOT NULL,
    high_id      BIGINT       NOT NULL,
    requested_by BIGINT       NOT NULL,
    note         VARCHAR(200) NULL,
    accepted_at  DATETIME(6)  NULL,
    created_at   DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (low_id, high_id),
    INDEX idx_friend_high (high_id),
    CONSTRAINT fk_friend_low FOREIGN KEY (low_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_friend_high FOREIGN KEY (high_id) REFERENCES users (id) ON DELETE CASCADE
);

-- BLOCK hides both players from each other. MUTE only quiets the other one for this player.
CREATE TABLE IF NOT EXISTS player_blocks (
    user_id    BIGINT      NOT NULL,
    other_id   BIGINT      NOT NULL,
    kind       VARCHAR(5)  NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (user_id, other_id),
    INDEX idx_block_other (other_id),
    CONSTRAINT fk_block_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_block_other FOREIGN KEY (other_id) REFERENCES users (id) ON DELETE CASCADE
);

-- Feed items remember how visible activity was when they happened; reading them checks today's
-- setting too, and the stricter one wins.
CREATE TABLE IF NOT EXISTS feed_events (
    id         BIGINT       NOT NULL AUTO_INCREMENT,
    user_id    BIGINT       NOT NULL,
    kind       VARCHAR(12)  NOT NULL,
    dedupe_key VARCHAR(120) NOT NULL,
    game_slug  VARCHAR(80)  NULL,
    ref_id     BIGINT       NULL,
    visibility VARCHAR(8)   NOT NULL,
    created_at DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    CONSTRAINT uk_feed UNIQUE (user_id, dedupe_key),
    CONSTRAINT fk_feed_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS threads (
    id          BIGINT        NOT NULL AUTO_INCREMENT,
    game_slug   VARCHAR(80)   NOT NULL,
    user_id     BIGINT        NULL,
    title       VARCHAR(120)  NOT NULL,
    body        VARCHAR(4000) NOT NULL,
    spoilers    BOOLEAN       NOT NULL DEFAULT FALSE,
    -- VISIBLE, HIDDEN (moderator) or DELETED (author)
    state       VARCHAR(8)    NOT NULL DEFAULT 'VISIBLE',
    created_at  DATETIME(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at  DATETIME(6)   NULL,
    last_active DATETIME(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    INDEX idx_thread_game (game_slug, last_active),
    INDEX idx_thread_active (last_active),
    CONSTRAINT fk_thread_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
);

-- Replies to a review or a thread.
CREATE TABLE IF NOT EXISTS replies (
    id          BIGINT        NOT NULL AUTO_INCREMENT,
    parent_type VARCHAR(6)    NOT NULL,
    parent_id   BIGINT        NOT NULL,
    user_id     BIGINT        NULL,
    body        VARCHAR(2000) NOT NULL,
    spoilers    BOOLEAN       NOT NULL DEFAULT FALSE,
    state       VARCHAR(8)    NOT NULL DEFAULT 'VISIBLE',
    created_at  DATETIME(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at  DATETIME(6)   NULL,
    PRIMARY KEY (id),
    INDEX idx_reply_parent (parent_type, parent_id, id),
    CONSTRAINT fk_reply_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS reactions (
    target_type VARCHAR(6) NOT NULL,
    target_id   BIGINT     NOT NULL,
    user_id     BIGINT     NOT NULL,
    liked       BOOLEAN    NOT NULL,
    PRIMARY KEY (target_type, target_id, user_id),
    INDEX idx_reaction_user (user_id),
    CONSTRAINT fk_reaction_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- Looking for people to play with.
CREATE TABLE IF NOT EXISTS listings (
    id           BIGINT       NOT NULL AUTO_INCREMENT,
    user_id      BIGINT       NOT NULL,
    game_slug    VARCHAR(80)  NOT NULL,
    platform     VARCHAR(20)  NOT NULL,
    crossplay    BOOLEAN      NOT NULL DEFAULT FALSE,
    language     VARCHAR(30)  NOT NULL,
    timezone     VARCHAR(40)  NOT NULL,
    availability VARCHAR(100) NOT NULL,
    play_style   VARCHAR(12)  NOT NULL,
    note         VARCHAR(500) NULL,
    state        VARCHAR(8)   NOT NULL DEFAULT 'OPEN',
    expires_at   DATETIME(6)  NOT NULL,
    created_at   DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    INDEX idx_listing_open (state, expires_at),
    CONSTRAINT fk_listing_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS reports (
    id          BIGINT       NOT NULL AUTO_INCREMENT,
    reporter_id BIGINT       NULL,
    target_type VARCHAR(8)   NOT NULL,
    target_id   BIGINT       NOT NULL,
    reason      VARCHAR(20)  NOT NULL,
    details     VARCHAR(500) NULL,
    state       VARCHAR(9)   NOT NULL DEFAULT 'OPEN',
    handled_by  BIGINT       NULL,
    resolution  VARCHAR(300) NULL,
    created_at  DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    handled_at  DATETIME(6)  NULL,
    PRIMARY KEY (id),
    INDEX idx_report_state (state, id),
    CONSTRAINT uk_report UNIQUE (reporter_id, target_type, target_id),
    CONSTRAINT fk_report_user FOREIGN KEY (reporter_id) REFERENCES users (id) ON DELETE SET NULL
);
