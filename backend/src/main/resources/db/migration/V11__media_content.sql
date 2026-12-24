-- The uploaded pictures themselves, large and small. They were files next to the server before, which
-- are gone on a host without a disk of its own (Vercel). When the server starts it fetches those that
-- are still there: a row without content is a picture whose file was lost.
ALTER TABLE media ADD COLUMN (
    content MEDIUMBLOB NULL,
    thumb   MEDIUMBLOB NULL
);
