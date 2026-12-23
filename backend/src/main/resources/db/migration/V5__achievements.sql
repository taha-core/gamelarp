-- Points, once per event. An event that turns out wrong is revoked, not deleted, so it can't be
-- earned a second time.
CREATE TABLE IF NOT EXISTS xp_events (
    id         BIGINT      NOT NULL AUTO_INCREMENT,
    user_id    BIGINT      NOT NULL,
    event_key  VARCHAR(120) NOT NULL,
    points     INT         NOT NULL,
    -- The day it happened. Empty when nobody knows; such points never count for a leaderboard.
    happened_on DATE       NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    revoked_at DATETIME(6) NULL,
    PRIMARY KEY (id),
    INDEX idx_xp_day (happened_on),
    CONSTRAINT uk_xp UNIQUE (user_id, event_key),
    CONSTRAINT fk_xp_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS badges (
    user_id    BIGINT      NOT NULL,
    badge      VARCHAR(40) NOT NULL,
    earned_at  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    revoked_at DATETIME(6) NULL,
    PRIMARY KEY (user_id, badge),
    CONSTRAINT fk_badge_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- Achievements inside a game. source: PLAYER (typed in) or STEAM (reported by Steam).
CREATE TABLE IF NOT EXISTS game_achievements (
    id          BIGINT       NOT NULL AUTO_INCREMENT,
    user_id     BIGINT       NOT NULL,
    game_slug   VARCHAR(80)  NOT NULL,
    source      VARCHAR(10)  NOT NULL DEFAULT 'PLAYER',
    external_id VARCHAR(120) NOT NULL,
    name        VARCHAR(120) NOT NULL,
    unlocked_at DATETIME(6)  NULL,
    created_at  DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    CONSTRAINT uk_game_achievement UNIQUE (user_id, game_slug, source, external_id),
    CONSTRAINT fk_game_achievement_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS challenge_entries (
    user_id      BIGINT      NOT NULL,
    challenge    VARCHAR(40) NOT NULL,
    joined_at    DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    completed_at DATETIME(6) NULL,
    PRIMARY KEY (user_id, challenge),
    CONSTRAINT fk_challenge_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);
