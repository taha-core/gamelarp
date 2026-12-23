package com.gamelarp.achievement;

import com.fasterxml.jackson.databind.JsonNode;
import com.gamelarp.account.PlayerClock;
import com.gamelarp.catalog.GameCatalog;
import com.gamelarp.feature.Features;
import com.gamelarp.library.LibraryChanged;
import com.gamelarp.notice.Notifier;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * Points, levels and badges. Nothing is "given" when something happens: {@link #refresh} works out
 * from the library what a player should have and brings the stored rows in line. Running it twice,
 * retrying it after a crash or reporting a completion ten times therefore changes nothing. What no
 * longer holds is revoked and comes back, without a second notification, if it holds again.
 */
@Service
public class Achievements {
    static final int FINISH = 100;
    static final int FULL = 50;
    static final int REPLAY = 25;
    static final int REVIEW = 20;
    /** More on one day than this earns nothing extra. */
    static final int FINISHES_A_DAY = 3;
    static final int REVIEWS_A_DAY = 2;

    private record Finished(String gameSlug, int run, String kind, LocalDate completedOn) {}

    private record Written(String gameSlug, Instant createdAt) {}

    private record Joined(String challenge, Instant joinedAt, Instant completedAt) {}

    private record Stored(String eventKey, int points, LocalDate happenedOn, boolean revoked) {}

    private record Deserved(int points, LocalDate day) {}

    /** What a player has right now. */
    public record State(int points, Badge.Facts facts, Set<String> badges) {}

    private static final Logger log = LoggerFactory.getLogger(Achievements.class);

    private final JdbcClient db;
    private final GameCatalog catalog;
    private final PlayerClock clock;
    private final Notifier notifier;
    private final Features features;
    private final Achievements self;
    private final Set<Long> waiting = ConcurrentHashMap.newKeySet();

    public Achievements(JdbcClient db, GameCatalog catalog, PlayerClock clock, Notifier notifier, Features features,
                        @Lazy Achievements self) {
        this.db = db;
        this.catalog = catalog;
        this.clock = clock;
        this.notifier = notifier;
        this.features = features;
        this.self = self;
    }

    /** Only remembers who: marking 200 games as finished is one refresh, not 200. */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void changed(LibraryChanged e) {
        if (features.on("achievements")) {
            waiting.add(e.userId());
        }
    }

    @Scheduled(fixedDelay = 2000)
    public void work() {
        for (Long user : List.copyOf(waiting)) {
            waiting.remove(user);
            try {
                self.refresh(user);
            } catch (RuntimeException e) {
                // Their next change, their next visit or tonight's round does it again.
                log.warn("Could not work out the points of player {}", user, e);
            }
        }
    }

    /** Whatever a restart or an error left undone, for everybody who was here lately. */
    @Scheduled(cron = "0 10 5 * * *")
    public void nightly() {
        if (features.on("achievements")) {
            waiting.addAll(db.sql("SELECT DISTINCT user_id FROM daily_active WHERE active_on >= ?").param(LocalDate.now().minusDays(2))
                    .query(Long.class).list());
        }
    }

    @Transactional
    public State refresh(long userId) {
        // One at a time per player, and nothing for an account that is gone.
        if (db.sql("SELECT id FROM users WHERE id = ? FOR UPDATE").param(userId).query(Long.class).optional().isEmpty()) {
            return new State(0, new Badge.Facts(0, 0, 0, 0, 0, 0, 0, 0, 0), Set.of());
        }
        Map<String, Deserved> deserved = new LinkedHashMap<>();
        List<Finished> finished = db.sql("""
                        SELECT e.game_slug, p.run, p.kind, p.completed_on FROM playthroughs p JOIN library_entries e ON e.id = p.entry_id
                        WHERE e.user_id = ? AND e.removed_at IS NULL AND p.completed = TRUE ORDER BY p.id""")
                .param(userId).query(Finished.class).list();
        finishes(finished, deserved);
        int reviews = reviews(userId, deserved);
        int challenges = challenges(userId, finished, deserved);

        Set<String> slugs = new HashSet<>();
        finished.forEach(f -> slugs.add(f.gameSlug()));
        List<JsonNode> games = games(slugs);
        Badge.Facts facts = new Badge.Facts(slugs.size(), Challenge.genres(games),
                (int) games.stream().filter(game -> game.path("pain").asInt() == 5).count(),
                (int) finished.stream().filter(f -> "FULL".equals(f.kind())).map(Finished::gameSlug).distinct().count(),
                (int) finished.stream().filter(f -> f.run() > 1).map(Finished::gameSlug).distinct().count(),
                reviews, biggestCollection(userId), streak(userId), challenges);
        Set<String> badges = badges(userId, facts, deserved);
        return new State(settle(userId, deserved), facts, badges);
    }

    private static void finishes(List<Finished> finished, Map<String, Deserved> deserved) {
        Map<LocalDate, Integer> perDay = new HashMap<>();
        Set<String> seen = new HashSet<>();
        for (Finished f : finished) {
            LocalDate day = f.completedOn();
            if (seen.add(f.gameSlug()) && (day == null || perDay.merge(day, 1, Integer::sum) <= FINISHES_A_DAY)) {
                deserved.put("finish:" + f.gameSlug(), new Deserved(FINISH, day));
            }
            if ("FULL".equals(f.kind()) && deserved.containsKey("finish:" + f.gameSlug())) {
                deserved.putIfAbsent("full:" + f.gameSlug(), new Deserved(FULL, day));
            }
            if (f.run() > 1 && deserved.containsKey("finish:" + f.gameSlug())) {
                deserved.putIfAbsent("replay:" + f.gameSlug(), new Deserved(REPLAY, day));
            }
        }
    }

    /** Reviews of games the player really played, a few a day. Returns how many there are. */
    private int reviews(long userId, Map<String, Deserved> deserved) {
        List<Written> written = db.sql("""
                        SELECT r.game_slug, r.created_at FROM reviews r
                        JOIN library_entries e ON e.user_id = r.user_id AND e.game_slug = r.game_slug AND e.removed_at IS NULL
                        WHERE r.user_id = ? AND r.is_published = TRUE AND (e.hours_played > 0 OR EXISTS
                          (SELECT 1 FROM playthroughs p WHERE p.entry_id = e.id AND p.completed = TRUE)) ORDER BY r.id""")
                .param(userId).query(Written.class).list();
        Map<LocalDate, Integer> perDay = new HashMap<>();
        Set<String> games = new HashSet<>();
        for (Written w : written) {
            LocalDate day = clock.day(userId, w.createdAt());
            if (games.add(w.gameSlug()) && perDay.merge(day, 1, Integer::sum) <= REVIEWS_A_DAY) {
                deserved.put("review:" + w.gameSlug(), new Deserved(REVIEW, day));
            }
        }
        return games.size();
    }

    private int challenges(long userId, List<Finished> finished, Map<String, Deserved> deserved) {
        int done = 0;
        for (Joined joined : db.sql("SELECT challenge, joined_at, completed_at FROM challenge_entries WHERE user_id = ?").param(userId)
                .query(Joined.class).list()) {
            Challenge.InMonth challenge = Challenge.InMonth.of(joined.challenge());
            if (challenge == null) {
                continue;
            }
            List<Finished> within = within(userId, joined, challenge, finished);
            boolean beaten = challenge.challenge().progress(games(slugs(within))) >= challenge.challenge().goal;
            if (beaten) {
                done++;
                deserved.put("challenge:" + joined.challenge(),
                        new Deserved(Challenge.POINTS, within.stream().map(Finished::completedOn).max(LocalDate::compareTo).orElseThrow()));
            }
            if (beaten != (joined.completedAt() != null)) {
                db.sql("UPDATE challenge_entries SET completed_at = " + (beaten ? "CURRENT_TIMESTAMP(6)" : "NULL") + " WHERE user_id = ? AND challenge = ?")
                        .params(userId, joined.challenge()).update();
            }
        }
        return done;
    }

    private List<Finished> within(long userId, Joined joined, Challenge.InMonth challenge, List<Finished> finished) {
        LocalDate from = clock.day(userId, joined.joinedAt());
        return finished.stream().filter(f -> f.completedOn() != null && !f.completedOn().isBefore(from)
                && !f.completedOn().isAfter(challenge.end())).toList();
    }

    /** How far a player is with a challenge they joined. */
    int progress(long userId, String key) {
        Challenge.InMonth challenge = Challenge.InMonth.of(key);
        Joined joined = db.sql("SELECT challenge, joined_at, completed_at FROM challenge_entries WHERE user_id = ? AND challenge = ?")
                .params(userId, key).query(Joined.class).optional().orElse(null);
        if (challenge == null || joined == null) {
            return 0;
        }
        List<Finished> finished = db.sql("""
                        SELECT e.game_slug, p.run, p.kind, p.completed_on FROM playthroughs p JOIN library_entries e ON e.id = p.entry_id
                        WHERE e.user_id = ? AND e.removed_at IS NULL AND p.completed = TRUE AND p.completed_on IS NOT NULL""")
                .param(userId).query(Finished.class).list();
        return Math.min(challenge.challenge().goal,
                challenge.challenge().progress(games(slugs(within(userId, joined, challenge, finished)))));
    }

    private static Set<String> slugs(List<Finished> finished) {
        Set<String> slugs = new HashSet<>();
        finished.forEach(f -> slugs.add(f.gameSlug()));
        return slugs;
    }

    private List<JsonNode> games(Set<String> slugs) {
        return slugs.stream().map(catalog::get).filter(Objects::nonNull).toList();
    }

    private int biggestCollection(long userId) {
        return db.sql("SELECT COALESCE(MAX(x.games), 0) FROM (SELECT COUNT(*) AS games FROM collection_items i "
                        + "JOIN collections c ON c.id = i.collection_id WHERE c.user_id = ? GROUP BY c.id) x")
                .param(userId).query(Integer.class).single();
    }

    private int streak(long userId) {
        TreeSet<LocalDate> days = new TreeSet<>(db.sql("SELECT DISTINCT s.played_on FROM play_sessions s "
                        + "JOIN library_entries e ON e.id = s.entry_id WHERE e.user_id = ? AND e.removed_at IS NULL")
                .param(userId).query(LocalDate.class).list());
        int longest = 0;
        int now = 0;
        LocalDate before = null;
        for (LocalDate day : days) {
            now = before != null && before.plusDays(1).equals(day) ? now + 1 : 1;
            longest = Math.max(longest, now);
            before = day;
        }
        return longest;
    }

    private Set<String> badges(long userId, Badge.Facts facts, Map<String, Deserved> deserved) {
        Map<String, Boolean> stored = new HashMap<>();
        db.sql("SELECT badge, revoked_at IS NOT NULL FROM badges WHERE user_id = ?").param(userId)
                .query((rs, n) -> stored.put(rs.getString(1), rs.getBoolean(2))).list();
        Set<String> now = new HashSet<>();
        for (Badge badge : Badge.values()) {
            boolean earned = badge.progress(facts) >= badge.goal;
            Boolean revoked = stored.get(badge.key);
            if (earned) {
                now.add(badge.key);
                deserved.put("badge:" + badge.key, new Deserved(Badge.POINTS, null));
                if (revoked == null) {
                    db.sql("INSERT INTO badges (user_id, badge) VALUES (?, ?)").params(userId, badge.key).update();
                    notifier.send(userId, Notifier.PROGRESS, "badge:" + badge.key, "New badge: " + badge.label + ". " + badge.text
                            + (badge.title == null ? "" : ". You can wear the title " + badge.title), "/my-library?view=achievements");
                } else if (revoked) {
                    db.sql("UPDATE badges SET revoked_at = NULL WHERE user_id = ? AND badge = ?").params(userId, badge.key).update();
                }
            } else if (Boolean.FALSE.equals(revoked)) {
                db.sql("UPDATE badges SET revoked_at = CURRENT_TIMESTAMP(6) WHERE user_id = ? AND badge = ?")
                        .params(userId, badge.key).update();
                // A title is only for who has the badge.
                db.sql("UPDATE profiles SET title = NULL WHERE user_id = ? AND title = ?").params(userId, badge.key).update();
            }
        }
        return now;
    }

    /** Brings the stored events in line and returns the total. */
    private int settle(long userId, Map<String, Deserved> deserved) {
        Map<String, Stored> stored = new HashMap<>();
        db.sql("SELECT event_key, points, happened_on, revoked_at IS NOT NULL AS revoked FROM xp_events WHERE user_id = ?").param(userId)
                .query(Stored.class).list().forEach(row -> stored.put(row.eventKey(), row));
        int before = stored.values().stream().filter(row -> !row.revoked()).mapToInt(Stored::points).sum();
        int total = 0;
        for (var entry : deserved.entrySet()) {
            Deserved want = entry.getValue();
            Stored have = stored.get(entry.getKey());
            total += want.points();
            if (have == null) {
                db.sql("INSERT INTO xp_events (user_id, event_key, points, happened_on) VALUES (?, ?, ?, ?)")
                        .params(userId, entry.getKey(), want.points(), want.day()).update();
            } else if (have.revoked() || have.points() != want.points() || !Objects.equals(have.happenedOn(), want.day())) {
                db.sql("UPDATE xp_events SET points = ?, happened_on = ?, revoked_at = NULL WHERE user_id = ? AND event_key = ?")
                        .params(want.points(), want.day(), userId, entry.getKey()).update();
            }
        }
        for (Stored row : stored.values()) {
            if (!row.revoked() && !deserved.containsKey(row.eventKey())) {
                db.sql("UPDATE xp_events SET revoked_at = CURRENT_TIMESTAMP(6) WHERE user_id = ? AND event_key = ?")
                        .params(userId, row.eventKey()).update();
            }
        }
        int level = Level.at(total).number();
        if (level > Level.at(before).number()) {
            notifier.send(userId, Notifier.PROGRESS, "level:" + level, "You reached level " + level, "/my-library?view=achievements");
        }
        return total;
    }

    /** Level 2 takes 100 points, and each one after it 100 more than the one before: 100, 300, 600, 1000. */
    public record Level(int number, int from, int next) {
        public static Level at(int points) {
            int n = 1;
            while (points >= start(n + 1)) {
                n++;
            }
            return new Level(n, start(n), start(n + 1));
        }

        private static int start(int n) {
            return 50 * n * (n - 1);
        }
    }
}
