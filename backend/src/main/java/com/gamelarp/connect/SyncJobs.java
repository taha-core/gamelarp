package com.gamelarp.connect;

import com.gamelarp.catalog.GameCatalog;
import com.gamelarp.connect.GameMatcher.Match;
import com.gamelarp.connect.Steam.Achievement;
import com.gamelarp.connect.Steam.Owned;
import com.gamelarp.feature.Features;
import com.gamelarp.library.LibraryService;
import com.gamelarp.library.LibraryStatus;
import com.gamelarp.notice.Notifier;
import com.gamelarp.web.Remote.Kind;
import com.gamelarp.web.Remote.Trouble;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.ConcurrencyFailureException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Brings a player's Steam games over, one job at a time. Steam is asked first and the library is
 * changed after that in one go, so a failure leaves everything as it was. A game that is missing
 * from Steam's answer is left alone.
 */
@Component
public class SyncJobs {
    static final String HIDDEN = "Steam doesn't show your games to anyone. In Steam's privacy settings, set \"Game details\" to public and try again.";

    /** minutes: Steam's. yours: what the library says now, or null when the game isn't in it. */
    public record Found(String gameSlug, int minutes, Integer yours) {}

    /** waiting: titles staff have to match first. missing: how many games GameLarp doesn't have, with the first titles. */
    public record Preview(int total, List<Found> fresh, List<Found> known, List<String> waiting, int missing, List<String> missingTitles) {}

    private record Job(long id, long connectionId, int attempts, boolean first) {}

    private record Connection(long id, long userId, String externalId, String playedAs, String unplayedAs, String skipped) {}

    /** A catalog game with everything Steam lists under it: some have two numbers for one game. */
    private static class Sum {
        int minutes;
        final List<Owned> parts = new ArrayList<>();
    }

    private record InLibrary(String gameSlug, String provider, Integer providerMinutes, int hoursPlayed) {}

    private record Seen(String externalId, int minutes) {}

    private record Fetch(String externalId, String gameSlug) {}

    private record Stored(long id, String externalId, String name, Instant unlockedAt) {}

    private static final Logger log = LoggerFactory.getLogger(SyncJobs.class);
    private static final String STEAM = "STEAM";
    private static final int TRIES = 4;
    // One call to Steam per game, so a big library takes several rounds.
    private static final int GAMES_PER_ROUND = 40;

    private final JdbcClient db;
    private final Steam steam;
    private final GameMatcher matcher;
    private final GameCatalog catalog;
    private final LibraryService library;
    private final Notifier notifier;
    private final Features features;
    private final TransactionTemplate tx;

    public SyncJobs(JdbcClient db, Steam steam, GameMatcher matcher, GameCatalog catalog, LibraryService library, Notifier notifier,
                    Features features, TransactionTemplate tx) {
        this.db = db;
        this.steam = steam;
        this.matcher = matcher;
        this.catalog = catalog;
        this.library = library;
        this.notifier = notifier;
        this.features = features;
        this.tx = tx;
    }

    // --- Preview ---------------------------------------------------------------------------------

    Preview preview(long userId, long connectionId, String steamId) {
        List<Owned> games = steam.games(steamId);
        Map<String, Sum> matched = new HashMap<>();
        List<String> waiting = new ArrayList<>();
        List<String> missing = new ArrayList<>();
        sort(games, matched, (game, likely) -> (likely == null ? missing : waiting).add(game.title()));
        Map<String, InLibrary> own = own(userId);
        List<Found> fresh = new ArrayList<>();
        List<Found> known = new ArrayList<>();
        matched.forEach((slug, sum) -> {
            InLibrary entry = own.get(slug);
            (entry == null ? fresh : known).add(new Found(slug, sum.minutes, entry == null ? null : entry.hoursPlayed() * 60));
        });
        fresh.sort((a, b) -> b.minutes() - a.minutes());
        known.sort((a, b) -> b.minutes() - a.minutes());
        db.sql("UPDATE connections SET state = 'CONNECTED', last_error = NULL WHERE id = ?").param(connectionId).update();
        return new Preview(games.size(), fresh, known, GameMatcher.firstTitles(waiting, 50), missing.size(), GameMatcher.firstTitles(missing, 50));
    }

    private void sort(List<Owned> games, Map<String, Sum> matched, java.util.function.BiConsumer<Owned, String> unmatched) {
        GameMatcher.Lookup lookup = matcher.new Lookup(STEAM);
        for (Owned game : games) {
            Match match = lookup.find(game.id(), game.title());
            if (match.slug() != null && catalog.isPublished(match.slug())) {
                Sum sum = matched.computeIfAbsent(match.slug(), slug -> new Sum());
                sum.minutes += game.minutes();
                sum.parts.add(game);
            } else {
                unmatched.accept(game, match.likely());
            }
        }
    }

    private Map<String, InLibrary> own(long userId) {
        Map<String, InLibrary> own = new HashMap<>();
        db.sql("SELECT game_slug, provider, provider_minutes, hours_played FROM library_entries WHERE user_id = ? AND removed_at IS NULL")
                .param(userId).query(InLibrary.class).list().forEach(entry -> own.put(entry.gameSlug(), entry));
        return own;
    }

    // --- The queue -------------------------------------------------------------------------------

    /** Does nothing if one is waiting or running already. */
    void enqueue(long connectionId) {
        try {
            db.sql("INSERT INTO sync_jobs (connection_id) VALUES (?)").param(connectionId).update();
        } catch (DuplicateKeyException already) {
            // Pressing the button again brings a delayed one forward.
            db.sql("UPDATE sync_jobs SET run_after = CURRENT_TIMESTAMP(6) WHERE connection_id = ? AND state = 'WAITING'").param(connectionId).update();
        }
    }

    /** Once a day for players who chose that. After a failure it leaves the account alone until the next day. */
    @Scheduled(initialDelay = 60_000, fixedDelay = 900_000)
    public void daily() {
        if (features.on("connections") && steam.configured()) {
            db.sql("""
                            SELECT c.id FROM connections c WHERE c.provider = 'STEAM' AND c.auto_sync = TRUE AND c.importing = TRUE AND c.state = 'CONNECTED'
                              AND NOT EXISTS (SELECT 1 FROM sync_jobs j WHERE j.connection_id = c.id AND j.created_at > ?) ORDER BY c.id LIMIT 200""")
                    .param(now().minusDays(1)).query(Long.class).list().forEach(this::enqueue);
            // Old jobs are only history.
            db.sql("DELETE FROM sync_jobs WHERE slot IS NULL AND created_at < ?").param(now().minusDays(90)).update();
        }
    }

    @Scheduled(fixedDelay = 2000)
    public void work() {
        if (!features.on("connections") || !steam.configured()) {
            return;
        }
        // Left running by a server that stopped in the middle.
        db.sql("UPDATE sync_jobs SET state = 'WAITING' WHERE state = 'RUNNING' AND run_after < ?").param(now()).update();
        Job job = db.sql("SELECT j.id, j.connection_id, j.attempts + 1 AS attempts, c.last_success_at IS NULL AS first FROM sync_jobs j "
                        + "JOIN connections c ON c.id = j.connection_id WHERE j.state = 'WAITING' AND j.run_after <= ? ORDER BY j.run_after, j.id LIMIT 1")
                .param(now()).query(Job.class).optional().orElse(null);
        if (job == null || db.sql("UPDATE sync_jobs SET state = 'RUNNING', attempts = attempts + 1, run_after = ? WHERE id = ? AND state = 'WAITING'")
                .params(now().plusMinutes(15), job.id()).update() == 0) {
            return;
        }
        Connection connection = db.sql("SELECT id, user_id, external_id, played_as, unplayed_as, skipped FROM connections WHERE id = ?")
                .param(job.connectionId()).query(Connection.class).optional().orElse(null);
        if (connection == null) {
            return;
        }
        try {
            String result = sync(connection, job.first());
            // Later rounds of the same job find nothing new; the first one has the news.
            db.sql("UPDATE sync_jobs SET result = COALESCE(result, ?) WHERE id = ?").params(result, job.id()).update();
            boolean more = features.on("achievements") && achievements(connection);
            if (more) {
                db.sql("UPDATE sync_jobs SET state = 'WAITING', attempts = 0, run_after = ? WHERE id = ?").params(now().plusSeconds(5), job.id()).update();
            } else {
                db.sql("UPDATE sync_jobs SET state = 'DONE', slot = NULL, finished_at = ? WHERE id = ?").params(now(), job.id()).update();
            }
        } catch (Steam.Hidden e) {
            hidden(connection.id());
            failed(job, connection, HIDDEN);
        } catch (Trouble e) {
            String message = e.kind() == Kind.DENIED ? "Steam refused GameLarp's key. Staff have to fix that; your games stay as they are."
                    : "Steam couldn't be read. " + e.getMessage() + " Your games stay as they are.";
            if (e.passing() && job.attempts() < TRIES) {
                // 1, 5 and 25 minutes, or as long as Steam asks for, within a day.
                Duration wait = Duration.ofMinutes((long) Math.pow(5, job.attempts() - 1.0));
                Duration asked = e.waitFor() == null || e.waitFor().compareTo(Duration.ofDays(1)) > 0 ? wait : e.waitFor();
                later(job, connection, message, asked.compareTo(wait) > 0 ? asked : wait);
            } else {
                failed(job, connection, message);
            }
        } catch (ConcurrencyFailureException e) {
            later(job, connection, "Your library was busy. It tries again in a minute.", Duration.ofMinutes(1));
        } catch (RuntimeException e) {
            log.warn("Steam sync {} failed", job.id(), e);
            failed(job, connection, "Something went wrong on our side. Your games stay as they are.");
        }
    }

    private void later(Job job, Connection connection, String message, Duration wait) {
        db.sql("UPDATE sync_jobs SET state = 'WAITING', run_after = ? WHERE id = ?").params(now().plus(wait), job.id()).update();
        db.sql("UPDATE connections SET last_error = ? WHERE id = ?").params(message, connection.id()).update();
    }

    private void failed(Job job, Connection connection, String message) {
        db.sql("UPDATE sync_jobs SET state = 'FAILED', slot = NULL, finished_at = ? WHERE id = ?").params(now(), job.id()).update();
        db.sql("UPDATE connections SET last_error = ? WHERE id = ?").params(message, connection.id()).update();
        notifier.send(connection.userId(), Notifier.SYNC, "sync-failed:" + connection.id() + ":" + LocalDate.now(ZoneOffset.UTC), message, "/account?view=connections");
    }

    void hidden(long connectionId) {
        db.sql("UPDATE connections SET state = 'PRIVATE', last_error = ? WHERE id = ?").params(HIDDEN, connectionId).update();
    }

    // --- Games -----------------------------------------------------------------------------------

    private String sync(Connection connection, boolean first) {
        List<Owned> games = steam.games(connection.externalId());
        String result = tx.execute(status -> apply(connection, games));
        if (first && result != null) {
            notifier.send(connection.userId(), Notifier.SYNC, "import:" + connection.id(), "Your Steam import is done: " + result, "/my-library");
        }
        return result;
    }

    /** Null when the player disconnected while Steam was being asked. */
    private String apply(Connection connection, List<Owned> games) {
        long userId = connection.userId();
        if (db.sql("SELECT id FROM connections WHERE id = ? FOR UPDATE").param(connection.id()).query(Long.class).optional().isEmpty()) {
            return null;
        }
        Map<String, Sum> matched = new HashMap<>();
        sort(games, matched, (game, likely) -> {
            if (likely != null) {
                matcher.ask(STEAM, game.id(), game.title(), likely);
            }
        });
        Map<String, Integer> seen = new HashMap<>();
        db.sql("SELECT external_id, minutes FROM connection_games WHERE connection_id = ?").param(connection.id()).query(Seen.class).list()
                .forEach(row -> seen.put(row.externalId(), row.minutes()));
        Map<String, InLibrary> own = own(userId);
        Set<String> skipped = new HashSet<>();
        for (String slug : Objects.requireNonNullElse(connection.skipped(), "").split(",")) {
            skipped.add(catalog.canonical(slug));
        }
        int added = 0;
        int updated = 0;
        for (Map.Entry<String, Sum> match : matched.entrySet()) {
            String slug = match.getKey();
            Sum sum = match.getValue();
            // Only the first time: a game the player removed later doesn't come back.
            boolean fresh = sum.parts.stream().noneMatch(part -> seen.containsKey(part.id()));
            InLibrary entry = own.get(slug);
            String as = sum.minutes > 0 ? connection.playedAs() : connection.unplayedAs();
            if (entry == null && fresh && as != null && !skipped.contains(slug)) {
                library.add(userId, slug, LibraryStatus.valueOf(as), null, null);
                library.providerTime(userId, slug, STEAM, sum.minutes, true);
                added++;
            } else if (entry != null && (!STEAM.equals(entry.provider()) || !Objects.equals(entry.providerMinutes(), sum.minutes))) {
                library.providerTime(userId, slug, STEAM, sum.minutes, false);
                updated++;
            }
            if (fresh && !skipped.contains(slug)) {
                owned(userId, slug);
            }
            for (Owned part : sum.parts) {
                remember(connection.id(), slug, part, seen.get(part.id()));
            }
        }
        db.sql("UPDATE library_entries SET provider_synced_at = ? WHERE user_id = ? AND provider = ? AND removed_at IS NULL")
                .params(now(), userId, STEAM).update();
        db.sql("UPDATE connections SET state = 'CONNECTED', last_error = NULL, last_success_at = ? WHERE id = ?").params(now(), connection.id()).update();
        return games.isEmpty() ? "This Steam account has no games." : added + updated == 0 ? "Nothing new."
                : (added == 1 ? "1 game" : added + " games") + " added, " + updated + " updated.";
    }

    /** Steam lists it, so the player has it. What they said themselves stays. */
    private void owned(long userId, String slug) {
        if (db.sql("UPDATE game_marks SET owned = COALESCE(owned, TRUE) WHERE user_id = ? AND game_slug = ?").params(userId, slug).update() == 0) {
            db.sql("INSERT INTO game_marks (user_id, game_slug, owned) VALUES (?, ?, TRUE)").params(userId, slug).update();
        }
    }

    private void remember(long connectionId, String slug, Owned game, Integer before) {
        LocalDateTime played = game.lastPlayed() == null ? null : LocalDateTime.ofInstant(game.lastPlayed(), ZoneOffset.UTC);
        if (before == null) {
            db.sql("INSERT INTO connection_games (connection_id, external_id, game_slug, minutes, last_played_at) VALUES (?, ?, ?, ?, ?)")
                    .params(connectionId, game.id(), slug, game.minutes(), played).update();
        } else if (before != game.minutes()) {
            db.sql("UPDATE connection_games SET minutes = ?, last_played_at = ?, achievements_at = NULL, synced_at = ? WHERE connection_id = ? AND external_id = ?")
                    .params(game.minutes(), played, now(), connectionId, game.id()).update();
        }
    }

    // --- Achievements ----------------------------------------------------------------------------

    /** Of games in the library that were played since the last time. Returns whether there are more. */
    private boolean achievements(Connection connection) {
        List<Fetch> waiting = db.sql("SELECT g.external_id, g.game_slug FROM connection_games g JOIN library_entries e "
                + "ON e.user_id = ? AND e.game_slug = g.game_slug AND e.removed_at IS NULL "
                + "WHERE g.connection_id = ? AND g.achievements_at IS NULL AND g.minutes > 0 ORDER BY g.minutes DESC LIMIT " + (GAMES_PER_ROUND + 1))
                .params(connection.userId(), connection.id()).query(Fetch.class).list();
        for (Fetch game : waiting.subList(0, Math.min(GAMES_PER_ROUND, waiting.size()))) {
            List<Achievement> list = steam.achievements(connection.externalId(), game.externalId());
            boolean there = Boolean.TRUE.equals(tx.execute(status -> store(connection, game.gameSlug(), game.externalId(), list)));
            if (!there) {
                return false;
            }
        }
        return waiting.size() > GAMES_PER_ROUND;
    }

    private boolean store(Connection connection, String slug, String app, List<Achievement> list) {
        if (db.sql("SELECT id FROM connections WHERE id = ? FOR UPDATE").param(connection.id()).query(Long.class).optional().isEmpty()) {
            return false;
        }
        Map<String, Stored> known = new HashMap<>();
        if (!list.isEmpty()) {
            db.sql("SELECT id, external_id, name, unlocked_at FROM game_achievements WHERE user_id = ? AND game_slug = ? AND source = 'STEAM'")
                    .params(connection.userId(), slug).query(Stored.class).list().forEach(row -> known.put(row.externalId(), row));
        }
        for (Achievement one : list) {
            String id = cut(one.id());
            String name = cut(one.name());
            Stored old = known.get(id);
            LocalDateTime when = one.unlockedAt() == null ? null : LocalDateTime.ofInstant(one.unlockedAt(), ZoneOffset.UTC);
            if (old == null) {
                db.sql("INSERT INTO game_achievements (user_id, game_slug, source, external_id, name, unlocked_at) VALUES (?, ?, 'STEAM', ?, ?, ?)")
                        .params(connection.userId(), slug, id, name, when).update();
                known.put(id, new Stored(0, id, name, one.unlockedAt()));
            } else if (!old.name().equals(name) || !Objects.equals(old.unlockedAt(), one.unlockedAt())) {
                db.sql("UPDATE game_achievements SET name = ?, unlocked_at = ? WHERE user_id = ? AND game_slug = ? AND source = 'STEAM' AND external_id = ?")
                        .params(name, when, connection.userId(), slug, id).update();
            }
        }
        db.sql("UPDATE connection_games SET achievements_at = ? WHERE connection_id = ? AND external_id = ?").params(now(), connection.id(), app).update();
        return true;
    }

    private static String cut(String text) {
        return text.length() > 120 ? text.substring(0, 120) : text;
    }

    private static LocalDateTime now() {
        return LocalDateTime.now(ZoneOffset.UTC);
    }
}
