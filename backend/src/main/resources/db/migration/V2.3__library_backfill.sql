-- Existing totals become time without a date, and finished games a playthrough without a date:
-- nobody knows when either happened, so nothing is put on the day of the upgrade.
-- Running this again changes nothing.
UPDATE library_entries SET undated_minutes = hours_played * 60
WHERE undated_minutes = 0 AND hours_played > 0
  AND NOT EXISTS (SELECT 1 FROM play_sessions s WHERE s.entry_id = library_entries.id);

INSERT INTO playthroughs (entry_id, run, completed, kind, source)
SELECT e.id, 1, TRUE, 'MAIN', 'LEGACY' FROM library_entries e
WHERE e.status = 'COMPLETED' AND NOT EXISTS (SELECT 1 FROM playthroughs p WHERE p.entry_id = e.id);
