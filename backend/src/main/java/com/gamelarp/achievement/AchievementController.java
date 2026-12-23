package com.gamelarp.achievement;

import com.gamelarp.account.AppUserDetails;
import com.gamelarp.account.PlayerClock;
import com.gamelarp.achievement.Achievements.Level;
import com.gamelarp.community.People;
import com.gamelarp.community.Player;
import com.gamelarp.feature.Feature;
import com.gamelarp.web.RateLimit;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** The player's points and badges, this month's challenges and the leaderboard. */
@RestController
@Feature("achievements")
public class AchievementController {
    /** players and share are null until enough people play here for a share to mean anything. */
    public record BadgeInfo(String key, String name, String text, String title, Integer players, Double share) {}

    public record Earned(String key, Instant earnedAt, int progress, int goal) {}

    public record Points(String eventKey, int points, LocalDate happenedOn) {}

    public record ChallengeInfo(String key, String name, String text, boolean joined, int progress, int goal, boolean beaten) {}

    public record Mine(int points, int level, int levelFrom, int levelNext, List<Earned> badges, List<Points> recent,
                       List<ChallengeInfo> challenges, LocalDate challengesEnd) {}

    /** rank is shared by players with the same points; the next one down skips as many places. */
    public record Place(int rank, Player player, int points, int level, boolean me) {}

    public record Board(LocalDate since, List<Place> places, Place mine, boolean takingPart) {}

    private record PlaceRow(int place, long userId, int points, int total, String username, String displayName, String avatar,
                            Boolean openProfile) {}

    /** Below this many players a percentage says more about who they are than about the badge. */
    private static final int SAMPLE = 50;

    private final Achievements achievements;
    private final PlayerClock clock;
    private final JdbcClient db;
    private final RateLimit limits;

    public AchievementController(Achievements achievements, PlayerClock clock, JdbcClient db, RateLimit limits) {
        this.achievements = achievements;
        this.clock = clock;
        this.db = db;
        this.limits = limits;
    }

    /** Every badge there is, and how rare it is among players who finished at least one game. */
    @GetMapping("/api/achievements")
    public List<BadgeInfo> all() {
        int players = db.sql("SELECT COUNT(*) FROM badges WHERE badge = ? AND revoked_at IS NULL").param(Badge.FIRST_FINISH.key)
                .query(Integer.class).single();
        Map<String, Integer> owners = new HashMap<>();
        if (players >= SAMPLE) {
            // Only among those same players, or a badge could belong to more than all of them.
            db.sql("SELECT b.badge, COUNT(*) FROM badges b JOIN badges f ON f.user_id = b.user_id AND f.badge = ? AND f.revoked_at IS NULL "
                            + "WHERE b.revoked_at IS NULL GROUP BY b.badge").param(Badge.FIRST_FINISH.key)
                    .query((rs, n) -> owners.put(rs.getString(1), rs.getInt(2))).list();
        }
        return Arrays.stream(Badge.values())
                .map(b -> new BadgeInfo(b.key, b.label, b.text, b.title, players >= SAMPLE ? players : null,
                        players >= SAMPLE ? owners.getOrDefault(b.key, 0) / (double) players : null))
                .toList();
    }

    @GetMapping("/api/me/points")
    public Mine mine(@AuthenticationPrincipal AppUserDetails me) {
        long id = me.getId();
        Achievements.State state = achievements.refresh(id);
        Level level = Level.at(state.points());
        Map<String, Instant> earned = new HashMap<>();
        db.sql("SELECT badge, earned_at FROM badges WHERE user_id = ? AND revoked_at IS NULL").param(id).query(EarnedRow.class).list()
                .forEach(row -> earned.put(row.badge(), row.earnedAt()));
        YearMonth month = YearMonth.from(clock.today(id, null));
        Map<String, Boolean> joined = new HashMap<>();
        db.sql("SELECT challenge, completed_at IS NOT NULL FROM challenge_entries WHERE user_id = ?").param(id)
                .query((rs, n) -> joined.put(rs.getString(1), rs.getBoolean(2))).list();
        return new Mine(state.points(), level.number(), level.from(), level.next(),
                Arrays.stream(Badge.values()).map(b -> new Earned(b.key, earned.get(b.key), b.progress(state.facts()), b.goal)).toList(),
                db.sql("SELECT event_key, points, happened_on FROM xp_events WHERE user_id = ? AND revoked_at IS NULL ORDER BY id DESC LIMIT 12")
                        .param(id).query(Points.class).list(),
                Arrays.stream(Challenge.values()).map(c -> {
                    String key = c.keyIn(month);
                    boolean in = joined.containsKey(key);
                    return new ChallengeInfo(key, c.label, c.text, in, in ? achievements.progress(id, key) : 0, c.goal,
                            joined.getOrDefault(key, false));
                }).toList(), month.atEndOfMonth());
    }

    private record EarnedRow(String badge, Instant earnedAt) {}

    @PutMapping("/api/me/challenges/{key}")
    public Mine join(@AuthenticationPrincipal AppUserDetails me, @PathVariable String key) {
        Challenge.InMonth challenge = Challenge.InMonth.of(key);
        if (challenge == null || !challenge.month().equals(YearMonth.from(clock.today(me.getId(), null)))) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "That challenge isn't running right now.");
        }
        if (db.sql("SELECT COUNT(*) FROM challenge_entries WHERE user_id = ? AND challenge = ?").params(me.getId(), key)
                .query(Integer.class).single() == 0) {
            db.sql("INSERT INTO challenge_entries (user_id, challenge) VALUES (?, ?)").params(me.getId(), key).update();
        }
        return mine(me);
    }

    /** A challenge that is beaten stays; leaving one only gives up on it. */
    @DeleteMapping("/api/me/challenges/{key}")
    public Mine leave(@AuthenticationPrincipal AppUserDetails me, @PathVariable String key) {
        db.sql("DELETE FROM challenge_entries WHERE user_id = ? AND challenge = ? AND completed_at IS NULL").params(me.getId(), key).update();
        return mine(me);
    }

    /**
     * Points for things that happened in the last 30 days or since New Year, among players who
     * chose to take part. Completions without a date don't count, and hours never earn points.
     */
    @GetMapping("/api/me/leaderboard")
    public Board board(@AuthenticationPrincipal AppUserDetails me, @RequestParam(defaultValue = "month") String window,
                       @RequestParam(defaultValue = "all") String who) {
        limits.check("board:" + me.getId(), 60, Duration.ofMinutes(1));
        LocalDate today = clock.today(me.getId(), null);
        LocalDate since = window.equals("year") ? today.withDayOfYear(1) : today.minusDays(29);
        String friends = " AND (u.id = :me OR EXISTS (SELECT 1 FROM friendships g WHERE g.accepted_at IS NOT NULL "
                + "AND ((g.low_id = u.id AND g.high_id = :me) OR (g.high_id = u.id AND g.low_id = :me))))";
        List<Place> places = db.sql("SELECT RANK() OVER (ORDER BY SUM(CASE WHEN x.happened_on >= :since THEN x.points ELSE 0 END) DESC) AS place, "
                        + "u.id AS user_id, SUM(CASE WHEN x.happened_on >= :since THEN x.points ELSE 0 END) AS points, SUM(x.points) AS total, "
                        + Player.COLUMNS + " FROM users u JOIN user_settings s ON s.user_id = u.id AND s.leaderboard = TRUE "
                        + "JOIN xp_events x ON x.user_id = u.id AND x.revoked_at IS NULL" + Player.JOIN
                        + "WHERE u.suspended_at IS NULL AND " + People.NOT_BLOCKED.formatted("u.id") + (who.equals("friends") ? friends : "")
                        + " GROUP BY u.id, u.username, u.display_name, pr.avatar, ps.profile_visibility"
                        + " HAVING SUM(CASE WHEN x.happened_on >= :since THEN x.points ELSE 0 END) > 0 ORDER BY place, u.username LIMIT 1000")
                .param("me", me.getId()).param("since", since).query(PlaceRow.class).list().stream()
                .map(r -> new Place(r.place(), Player.of(r.username(), r.displayName(), r.avatar(), r.openProfile()), r.points(),
                        Level.at(r.total()).number(), r.userId() == me.getId()))
                .toList();
        boolean takingPart = db.sql("SELECT COUNT(*) FROM user_settings WHERE user_id = ? AND leaderboard = TRUE").param(me.getId())
                .query(Integer.class).single() > 0;
        return new Board(since, places.stream().limit(50).toList(), places.stream().filter(Place::me).findFirst().orElse(null), takingPart);
    }
}
