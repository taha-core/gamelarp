ALTER TABLE contact_messages ADD COLUMN (
    state      VARCHAR(8)  NOT NULL DEFAULT 'NEW',
    handled_by BIGINT      NULL,
    handled_at DATETIME(6) NULL
);
