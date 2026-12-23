package com.gamelarp.library;

import com.gamelarp.account.PlayerClock;
import com.gamelarp.catalog.GameCatalog;
import com.gamelarp.community.GameCompleted;
import com.gamelarp.library.LibraryRequests.Completion;
import com.gamelarp.library.LibraryRequests.Entry;
import com.gamelarp.library.LibraryRequests.Run;
import com.gamelarp.library.LibraryRequests.Session;
import com.gamelarp.library.LibraryRequests.SessionUpdate;
import com.gamelarp.library.LibraryRequests.Update;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Everything that changes a player's library goes through here: the site, bulk actions, imports
 * and connected accounts. Every query is limited to the player's id.
 *
 * <p>Playtime: hours_played is always the lifetime total. It is worked out from time without a date
 * plus dated sessions, or from the connected account's number (TimeSource), and never typed in twice.
 *
 * <p>Completions: a game counts as finished while its latest run is completed. Moving it back to
 * Playing takes that back, as a correction. "Replay" keeps it and opens the next run.
 */
@Service
@Transactional
public class LibraryService {
    private static final int MAX_MINUTES = 9999 * 60;

    private final LibraryRepository library;
    private final GameCatalog catalog;
    private final PlayerClock clock;
    private final JdbcClient db;
    private final ApplicationEventPublisher events;

    public LibraryService(LibraryRepository library, GameCatalog catalog, PlayerClock clock, JdbcClient db,
                          ApplicationEventPublisher events) {
        this.library = library;
        this.catalog = catalog;
        this.clock = clock;
        this.db = db;
        this.events = events;
    }

    // --- Reading --------------------------------------------------------------------------------

    /** The whole library in three queries, however many games it has. */
    public List<Entry> list(long userId) {
        Map<Long, Dated> dated = db.sql("""
                        SELECT s.entry_id, SUM(s.minutes) AS minutes, MAX(s.played_on) AS last_day
                        FROM play_sessions s JOIN library_entries e ON e.id = s.entry_id
                        WHERE e.user_id = ? AND e.removed_at IS NULL GROUP BY s.entry_id""")
                .param(userId)
                .query((rs, n) -> Map.entry(rs.getLong(1), new Dated(rs.getInt(2), rs.getObject(3, LocalDate.class))))
                .list().stream().collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
        Map<Long, List<Run>> runs = new HashMap<>();
        db.sql("""
                        SELECT p.entry_id, p.id, p.run, p.completed, p.kind, p.started_on, p.completed_on
                        FROM playthroughs p JOIN library_entries e ON e.id = p.entry_id
                        WHERE e.user_id = ? AND e.removed_at IS NULL ORDER BY p.run""")
                .param(userId)
                .query((rs, n) -> runs.computeIfAbsent(rs.getLong(1), id -> new ArrayList<>()).add(run(rs)))
                .list();
        return library.findByUserIdOrderByAddedAtDescIdDesc(userId).stream()
                .map(e -> entry(e, dated.getOrDefault(e.getId(), Dated.NONE), runs.getOrDefault(e.getId(), List.of())))
                .toList();
    }

    public List<Session> sessions(long userId) {
        return db.sql("""
                        SELECT s.id, e.game_slug, s.played_on, s.minutes, s.note, s.source
                        FROM play_sessions s JOIN library_entries e ON e.id = s.entry_id
                        WHERE e.user_id = ? AND e.removed_at IS NULL ORDER BY s.played_on DESC, s.id DESC""")
                .param(userId).query(Session.class).list();
    }

    // --- Adding and removing ---------------------------------------------------------------------

    public Entry add(long userId, String slug, LibraryStatus status, Integer hours, String notes) {
        if (!catalog.isPublished(slug)) {
            throw error(HttpStatus.NOT_FOUND, "There is no game called \"" + slug + "\".");
        }
        if (library.existsByUserIdAndGameSlug(userId, slug)) {
            throw error(HttpStatus.CONFLICT, "That game is already in your library.");
        }
        // Added again instead of undone: a fresh start, without what the removed one held.
        forget(userId, slug);
        LibraryEntry entry = new LibraryEntry(userId, slug, status);
        entry.setHoursPlayed(hours == null ? 0 : hours);
        entry.setUndatedMinutes(entry.getHoursPlayed() * 60);
        entry.setNotes(cleanNotes(notes));
        library.saveAndFlush(entry);
        if (status == LibraryStatus.COMPLETED) {
            // It was finished before it got here, and nobody said when.
            insertRun(entry, 1, true, Completion.MAIN, null, null);
        }
        record(userId, slug, "ADDED", status.name());
        return changed(entry);
    }

    /** Hides the game with everything that belongs to it, so Undo can bring all of it back. */
    public void remove(long userId, String slug) {
        LibraryEntry entry = find(userId, slug);
        db.sql("UPDATE library_entries SET removed_at = CURRENT_TIMESTAMP(6) WHERE id = ?").param(entry.getId()).update();
        record(userId, slug, "REMOVED", null);
        events.publishEvent(new LibraryChanged(userId, slug));
    }

    /** Undo: the same row again, with its dates, sessions, tags and places in collections. */
    public Entry restore(long userId, String slug) {
        int restored = db.sql("UPDATE library_entries SET removed_at = NULL "
                        + "WHERE user_id = ? AND game_slug = ? AND removed_at IS NOT NULL")
                .params(userId, slug).update();
        if (restored == 0 && !library.existsByUserIdAndGameSlug(userId, slug)) {
            throw error(HttpStatus.NOT_FOUND, "There is nothing to undo for that game.");
        }
        return changed(find(userId, slug));
    }

    /** Removed games are deleted for good after 30 days. */
    @Scheduled(cron = "0 20 4 * * *")
    public void deleteOldRemovals() {
        db.sql("SELECT user_id, game_slug FROM library_entries WHERE removed_at < ?")
                .param(clock.now().minusDays(30))
                .query((rs, n) -> Map.entry(rs.getLong(1), rs.getString(2))).list()
                .forEach(gone -> forget(gone.getKey(), gone.getValue()));
    }

    private void forget(long userId, String slug) {
        int deleted = db.sql("DELETE FROM library_entries WHERE user_id = ? AND game_slug = ? AND removed_at IS NOT NULL")
                .params(userId, slug).update();
        if (deleted > 0) {
            db.sql("DELETE FROM game_tags WHERE game_slug = ? AND tag_id IN (SELECT id FROM tags WHERE user_id = ?)")
                    .params(slug, userId).update();
            db.sql("DELETE FROM collection_items WHERE game_slug = ? "
                    + "AND collection_id IN (SELECT id FROM collections WHERE user_id = ?)").params(slug, userId).update();
        }
    }

    // --- Changing --------------------------------------------------------------------------------

    public Entry update(long userId, String slug, Update change) {
        LibraryEntry entry = find(userId, slug);
        LocalDate today = clock.today(userId, change.day());
        LibraryStatus before = entry.getStatus();
        if (Boolean.TRUE.equals(change.replaying())) {
            startReplay(entry, today);
        } else if (Boolean.FALSE.equals(change.replaying())) {
            stopReplay(entry);
        } else if (change.status() != null) {
            Run unfinished = latestRun(entry);
            setStatus(entry, change.status(), change.completion(), today);
            if (change.status() == LibraryStatus.COMPLETED && (unfinished == null || !unfinished.completed())) {
                Run done = latestRun(entry);
                events.publishEvent(new GameCompleted(userId, slug, done.id(), done.run()));
            }
        }
        if (change.timeSource() != null) {
            if (change.timeSource() != TimeSource.MANUAL && entry.getProviderMinutes() == null) {
                throw error(HttpStatus.CONFLICT, "No connected account has reported time for this game.");
            }
            entry.setTimeSource(change.timeSource());
        }
        if (change.hoursPlayed() != null) {
            setTotalHours(entry, change.hoursPlayed());
        }
        if (change.notes() != null) {
            entry.setNotes(cleanNotes(change.notes()));
        }
        if (before != entry.getStatus()) {
            record(userId, slug, "STATUS", before + " > " + entry.getStatus());
        }
        return changed(entry);
    }

    void setStatus(LibraryEntry entry, LibraryStatus status, Completion completion, LocalDate today) {
        Run latest = latestRun(entry);
        if (status == LibraryStatus.COMPLETED) {
            if (latest == null) {
                insertRun(entry, 1, true, completion == null ? Completion.MAIN : completion, null, today);
            } else {
                Completion kind = completion != null ? completion : latest.kind() != null ? latest.kind() : Completion.MAIN;
                LocalDate day = latest.completed() ? latest.completedOn() : today;
                db.sql("UPDATE playthroughs SET completed = TRUE, kind = ?, completed_on = ? WHERE id = ?")
                        .params(kind.name(), day, latest.id()).update();
            }
        } else if (latest != null && latest.completed()) {
            // Not finished after all.
            db.sql("UPDATE playthroughs SET completed = FALSE WHERE id = ?").param(latest.id()).update();
        }
        entry.setStatus(status);
    }

    private void startReplay(LibraryEntry entry, LocalDate today) {
        Run latest = latestRun(entry);
        if (latest == null || (!latest.completed() && latest.run() == 1)) {
            throw error(HttpStatus.CONFLICT, "Finish it once before you replay it.");
        }
        if (latest.completed()) {
            insertRun(entry, latest.run() + 1, false, null, today, null);
        }
        entry.setStatus(LibraryStatus.CURRENTLY_PLAYING);
    }

    private void stopReplay(LibraryEntry entry) {
        Run latest = latestRun(entry);
        if (latest != null && latest.run() > 1 && !latest.completed()) {
            db.sql("DELETE FROM playthroughs WHERE id = ?").param(latest.id()).update();
            entry.setStatus(LibraryStatus.COMPLETED);
        }
    }

    public Entry updateRun(long userId, String slug, long runId, LibraryRequests.RunUpdate change) {
        LibraryEntry entry = find(userId, slug);
        if (change.completedOn() != null) {
            clock.requirePast(change.completedOn());
        }
        int updated = db.sql("UPDATE playthroughs SET kind = ?, completed_on = ? WHERE id = ? AND entry_id = ? AND completed = TRUE")
                .params(change.kind().name(), change.completedOn(), runId, entry.getId()).update();
        if (updated == 0) {
            throw error(HttpStatus.NOT_FOUND, "That playthrough is gone.");
        }
        return changed(entry);
    }

    // --- Playtime --------------------------------------------------------------------------------

    /** The player typed a new total. The difference is time without a date. */
    void setTotalHours(LibraryEntry entry, int hours) {
        if (hours == entry.getHoursPlayed()) {
            return;
        }
        int dated = dated(entry).minutes();
        if (hours * 60 < dated) {
            throw error(HttpStatus.CONFLICT, "You logged " + hoursText(dated)
                    + " on dated sessions. Change those first, in the game's history.");
        }
        entry.setUndatedMinutes(hours * 60 - dated);
        entry.setTimeSource(TimeSource.MANUAL);
    }

    public Entry addSession(long userId, String slug, SessionUpdate session) {
        LibraryEntry entry = find(userId, slug);
        clock.requirePast(session.playedOn());
        insertSession(entry, session.playedOn(), session.minutes(), session.note(), "PLAYER", null);
        return changed(entry);
    }

    public Entry updateSession(long userId, String slug, long id, SessionUpdate session) {
        LibraryEntry entry = find(userId, slug);
        clock.requirePast(session.playedOn());
        int updated = db.sql("UPDATE play_sessions SET played_on = ?, minutes = ?, note = ? WHERE id = ? AND entry_id = ?")
                .params(session.playedOn(), session.minutes(), cleanNotes(session.note()), id, entry.getId()).update();
        requireSession(updated);
        return changed(entry);
    }

    public Entry deleteSession(long userId, String slug, long id) {
        LibraryEntry entry = find(userId, slug);
        requireSession(db.sql("DELETE FROM play_sessions WHERE id = ? AND entry_id = ?").params(id, entry.getId()).update());
        return changed(entry);
    }

    /**
     * The plus and minus buttons. Plus is an hour played today. Minus takes back today's hour if
     * there is one, and otherwise corrects the time without a date.
     */
    public Entry nudge(long userId, String slug, int hours, LocalDate day) {
        LibraryEntry entry = find(userId, slug);
        if (Math.abs(hours) != 1) {
            throw error(HttpStatus.BAD_REQUEST, "Add or take off one hour at a time.");
        }
        if (entry.getTimeSource() == TimeSource.PROVIDER) {
            throw error(HttpStatus.CONFLICT, "A connected account keeps this total. Switch to your own number first.");
        }
        LocalDate today = clock.today(userId, day);
        Map.Entry<Long, Integer> quick = db.sql("SELECT id, minutes FROM play_sessions "
                        + "WHERE entry_id = ? AND played_on = ? AND source = 'QUICK'")
                .params(entry.getId(), today).query((rs, n) -> Map.entry(rs.getLong(1), rs.getInt(2))).optional().orElse(null);
        if (hours > 0) {
            if (quick == null) {
                insertSession(entry, today, 60, null, "QUICK", null);
            } else if (quick.getValue() + 60 > 1440) {
                throw error(HttpStatus.CONFLICT, "That is already 24 hours today.");
            } else {
                setSessionMinutes(quick.getKey(), quick.getValue() + 60);
            }
        } else if (quick != null) {
            setSessionMinutes(quick.getKey(), quick.getValue() - 60);
        } else if (entry.getUndatedMinutes() > 0) {
            entry.setUndatedMinutes(Math.max(0, entry.getUndatedMinutes() - 60));
        } else {
            throw error(HttpStatus.CONFLICT, "All of this time is on dated sessions. Change them in the game's history.");
        }
        return changed(entry);
    }

    private void setSessionMinutes(long id, int minutes) {
        if (minutes <= 0) {
            db.sql("DELETE FROM play_sessions WHERE id = ?").param(id).update();
        } else {
            db.sql("UPDATE play_sessions SET minutes = ? WHERE id = ?").params(minutes, id).update();
        }
    }

    void insertSession(LibraryEntry entry, LocalDate day, int minutes, String note, String source, String importKey) {
        db.sql("INSERT INTO play_sessions (entry_id, played_on, minutes, note, source, import_key) VALUES (?, ?, ?, ?, ?, ?)")
                .params(entry.getId(), day, minutes, cleanNotes(note), source, importKey).update();
    }

    /**
     * A connected account reported this game's total. It never lowers or replaces what the player
     * entered: when both have time and disagree, the player picks (time_conflict).
     */
    public void providerTime(long userId, String slug, String provider, int minutes, boolean newEntry) {
        LibraryEntry entry = find(userId, slug);
        boolean first = entry.getProviderMinutes() == null;
        entry.setProviderTime(provider, minutes, java.time.Instant.now());
        int own = entry.getUndatedMinutes() + dated(entry).minutes();
        // The same time under two names, as after disconnecting and connecting again.
        boolean same = minutes >= own && minutes - own < 60;
        if (newEntry || (first && (own == 0 || same))) {
            entry.setTimeSource(TimeSource.PROVIDER);
        } else if (first && Math.abs(own - minutes) >= 60) {
            entry.setTimeConflict(true);
        }
        changed(entry);
    }

    /** Forgets a disconnected account's numbers; the total it gave stays as the player's own. */
    public void dropProvider(long userId, String provider) {
        for (LibraryEntry entry : library.findByUserIdOrderByAddedAtDescIdDesc(userId)) {
            if (provider.equals(entry.getProvider())) {
                int dated = dated(entry).minutes();
                int total = total(entry, dated);
                entry.setUndatedMinutes(Math.max(0, total - dated));
                entry.setTimeSource(TimeSource.MANUAL);
                entry.setProviderTime(null, null, null);
                changed(entry);
            }
        }
    }

    private static int total(LibraryEntry entry, int dated) {
        int own = entry.getUndatedMinutes() + dated;
        int provider = entry.getProviderMinutes() == null ? 0 : entry.getProviderMinutes();
        return switch (entry.getTimeSource()) {
            case MANUAL -> own;
            case PROVIDER -> Math.max(provider, dated);
            case BOTH -> own + provider;
        };
    }

    // --- Shared ----------------------------------------------------------------------------------

    LibraryEntry find(long userId, String slug) {
        LibraryEntry entry = library.findByUserIdAndGameSlug(userId, slug)
                .orElseThrow(() -> error(HttpStatus.NOT_FOUND, "That game is not in your library."));
        // An older version of the server only knows hours_played. If it changed the total since
        // (after a rollback), that total is the right one.
        int dated = dated(entry).minutes();
        if (entry.getTimeSource() == TimeSource.MANUAL && toHours(total(entry, dated)) != entry.getHoursPlayed()) {
            entry.setUndatedMinutes(Math.max(0, entry.getHoursPlayed() * 60 - dated));
        }
        return entry;
    }

    /** Works out the total again, saves, tells the rest of the server and gives the answer. */
    Entry changed(LibraryEntry entry) {
        Dated dated = dated(entry);
        int total = total(entry, dated.minutes());
        if (total > MAX_MINUTES) {
            throw error(HttpStatus.BAD_REQUEST, LibraryRequests.HOURS);
        }
        entry.setHoursPlayed(toHours(total));
        library.saveAndFlush(entry);
        events.publishEvent(new LibraryChanged(entry.getUserId(), entry.getGameSlug()));
        return entry(entry, dated, runs(entry));
    }

    private static Entry entry(LibraryEntry e, Dated dated, List<Run> runs) {
        Run latest = runs.isEmpty() ? null : runs.getLast();
        boolean replaying = latest != null && latest.run() > 1 && !latest.completed();
        return new Entry(e.getGameSlug(), e.getStatus(), e.getHoursPlayed(), e.getNotes(), e.getAddedAt(), e.getUpdatedAt(),
                total(e, dated.minutes()), e.getUndatedMinutes(), dated.lastDay(), replaying, runs,
                e.getTimeSource(), e.getProvider(), e.getProviderMinutes(), e.getProviderSyncedAt(), e.isTimeConflict());
    }

    private record Dated(int minutes, LocalDate lastDay) {
        static final Dated NONE = new Dated(0, null);
    }

    private Dated dated(LibraryEntry entry) {
        return db.sql("SELECT COALESCE(SUM(minutes), 0), MAX(played_on) FROM play_sessions WHERE entry_id = ?")
                .param(entry.getId())
                .query((rs, n) -> new Dated(rs.getInt(1), rs.getObject(2, LocalDate.class))).single();
    }

    List<Run> runs(LibraryEntry entry) {
        return db.sql("SELECT entry_id, id, run, completed, kind, started_on, completed_on "
                        + "FROM playthroughs WHERE entry_id = ? ORDER BY run")
                .param(entry.getId()).query((rs, n) -> run(rs)).list();
    }

    private Run latestRun(LibraryEntry entry) {
        List<Run> runs = runs(entry);
        return runs.isEmpty() ? null : runs.getLast();
    }

    private static Run run(java.sql.ResultSet rs) throws java.sql.SQLException {
        String kind = rs.getString("kind");
        return new Run(rs.getLong("id"), rs.getInt("run"), rs.getBoolean("completed"),
                kind == null ? null : Completion.valueOf(kind),
                rs.getObject("started_on", LocalDate.class), rs.getObject("completed_on", LocalDate.class));
    }

    void insertRun(LibraryEntry entry, int run, boolean completed, Completion kind, LocalDate started, LocalDate completedOn) {
        db.sql("INSERT INTO playthroughs (entry_id, run, completed, kind, started_on, completed_on) VALUES (?, ?, ?, ?, ?, ?)")
                .params(entry.getId(), run, completed, kind == null ? null : kind.name(), started, completedOn).update();
    }

    void record(long userId, String slug, String kind, String detail) {
        db.sql("INSERT INTO library_events (user_id, game_slug, kind, detail) VALUES (?, ?, ?, ?)")
                .params(userId, slug, kind, detail).update();
    }

    private static void requireSession(int rows) {
        if (rows == 0) {
            throw error(HttpStatus.NOT_FOUND, "That session is gone.");
        }
    }

    static int toHours(int minutes) {
        return Math.round(minutes / 60f);
    }

    private static String hoursText(int minutes) {
        return minutes % 60 == 0 ? minutes / 60 + "h" : minutes / 60 + "h " + minutes % 60 + "m";
    }

    /** Trims notes; an empty note is stored as no note. */
    static String cleanNotes(String notes) {
        String trimmed = Objects.requireNonNullElse(notes, "").strip();
        return trimmed.isEmpty() ? null : trimmed;
    }

    static ResponseStatusException error(HttpStatus status, String message) {
        return new ResponseStatusException(status, message);
    }
}
