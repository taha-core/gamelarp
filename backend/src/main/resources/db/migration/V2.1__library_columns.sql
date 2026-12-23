-- Playtime with a source, replays and Undo. Old columns keep their meaning: hours_played is still
-- the lifetime total in whole hours.
ALTER TABLE library_entries ADD COLUMN (
    -- Time without a date: the total from before sessions existed, and later corrections to it.
    undated_minutes    INT         NOT NULL DEFAULT 0,
    -- What a connected account (Steam) reports, kept apart from the player's own numbers.
    provider_minutes   INT         NULL,
    provider           VARCHAR(20) NULL,
    provider_synced_at DATETIME(6) NULL,
    -- Which one counts: MANUAL, PROVIDER, or BOTH added up (two platforms).
    time_source        VARCHAR(10) NOT NULL DEFAULT 'MANUAL',
    time_conflict      BOOLEAN     NOT NULL DEFAULT FALSE,
    -- Set when the player removes the game. Undo clears it; a month later the row is deleted.
    removed_at         DATETIME(6) NULL
);
