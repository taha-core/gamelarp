ALTER TABLE users ADD COLUMN (
    role              VARCHAR(10)  NOT NULL DEFAULT 'PLAYER',
    display_name      VARCHAR(40)  NULL,
    -- Empty for accounts from before email checks; they keep working as they are.
    email_verified_at DATETIME(6)  NULL,
    -- Encrypted with gamelarp.secret-key. In use once totp_enabled_at is set.
    totp_secret       VARCHAR(200) NULL,
    totp_enabled_at   DATETIME(6)  NULL,
    totp_last_step    BIGINT       NULL,
    -- Raising this number logs the account out everywhere.
    session_version   INT          NOT NULL DEFAULT 0,
    suspended_at      DATETIME(6)  NULL,
    suspended_reason  VARCHAR(300) NULL
);
