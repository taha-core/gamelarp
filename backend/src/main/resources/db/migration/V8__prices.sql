-- One thing for sale: a game, in one edition, at one store, in one region and currency.
CREATE TABLE IF NOT EXISTS offers (
    id              BIGINT       NOT NULL AUTO_INCREMENT,
    source          VARCHAR(20)  NOT NULL,
    game_slug       VARCHAR(80)  NOT NULL,
    store           VARCHAR(40)  NOT NULL,
    platform        VARCHAR(20)  NOT NULL DEFAULT 'PC',
    edition         VARCHAR(120) NOT NULL DEFAULT 'Standard',
    region          VARCHAR(2)   NOT NULL,
    currency        VARCHAR(3)   NOT NULL,
    url             VARCHAR(500) NULL,
    -- PAID, FREE_TO_PLAY, GIVEAWAY (keep it) or FREE_NOW (maybe only for a weekend)
    kind            VARCHAR(12)  NOT NULL DEFAULT 'PAID',
    available       BOOLEAN      NOT NULL DEFAULT TRUE,
    -- In the currency's smallest unit. Empty when the price is not known; never 0 for "unknown".
    price           BIGINT       NULL,
    regular_price   BIGINT       NULL,
    deal_ends_at    DATETIME(6)  NULL,
    checked_at      DATETIME(6)  NOT NULL,
    changed_at      DATETIME(6)  NOT NULL,
    first_seen_at   DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    INDEX idx_offer_region (region, changed_at),
    CONSTRAINT uk_offer UNIQUE (game_slug, store, platform, edition, region, currency)
);

-- A row each time an offer changed. Between two rows the price stayed the same.
CREATE TABLE IF NOT EXISTS price_snapshots (
    id            BIGINT      NOT NULL AUTO_INCREMENT,
    offer_id      BIGINT      NOT NULL,
    price         BIGINT      NULL,
    regular_price BIGINT      NULL,
    kind          VARCHAR(12) NOT NULL,
    available     BOOLEAN     NOT NULL,
    seen_at       DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    INDEX idx_snapshot_offer (offer_id, seen_at),
    CONSTRAINT fk_snapshot_offer FOREIGN KEY (offer_id) REFERENCES offers (id) ON DELETE CASCADE
);

-- What a player wants to hear about. The game '*' stands for everything on their wishlist.
CREATE TABLE IF NOT EXISTS price_alerts (
    id         BIGINT      NOT NULL AUTO_INCREMENT,
    user_id    BIGINT      NOT NULL,
    game_slug  VARCHAR(80) NOT NULL,
    -- DROP (any drop), TARGET (at or under), PERCENT (at least this much off) or FREE
    kind       VARCHAR(7)  NOT NULL,
    threshold  BIGINT      NULL,
    region     VARCHAR(2)  NOT NULL,
    -- Only a target needs one. Empty: whatever most stores in the region use.
    currency   VARCHAR(3)  NOT NULL DEFAULT '',
    muted      BOOLEAN     NOT NULL DEFAULT FALSE,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    INDEX idx_alert_region (region),
    CONSTRAINT uk_alert UNIQUE (user_id, game_slug, kind, region, currency),
    CONSTRAINT fk_alert_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- What an alert saw last. While it holds, the same deal isn't announced again.
CREATE TABLE IF NOT EXISTS alert_state (
    alert_id  BIGINT      NOT NULL,
    game_slug VARCHAR(80) NOT NULL,
    holds     BOOLEAN     NOT NULL,
    price     BIGINT      NULL,
    PRIMARY KEY (alert_id, game_slug),
    CONSTRAINT fk_state_alert FOREIGN KEY (alert_id) REFERENCES price_alerts (id) ON DELETE CASCADE
);

-- When each region was read last, and when it is due again.
CREATE TABLE IF NOT EXISTS price_runs (
    region     VARCHAR(2)   NOT NULL,
    checked_at DATETIME(6)  NULL,
    run_after  DATETIME(6)  NOT NULL,
    attempts   INT          NOT NULL DEFAULT 0,
    error      VARCHAR(300) NULL,
    PRIMARY KEY (region)
);
