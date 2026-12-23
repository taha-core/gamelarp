-- Reviews written while logged in belong to the account. Old and guest reviews stay without one:
-- a matching name proves nothing.
ALTER TABLE reviews ADD COLUMN (
    user_id    BIGINT      NULL,
    updated_at DATETIME(6) NULL,
    -- Why a review is hidden: MODERATOR or AUTHOR. Only read when is_published is false.
    hidden_by  VARCHAR(10) NULL
);
