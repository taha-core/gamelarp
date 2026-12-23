package com.gamelarp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.gamelarp.achievement.Achievements;
import com.gamelarp.notice.Notifier;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.transaction.support.TransactionTemplate;

/** Points and badges are worked out from the library, so nothing can be earned twice. */
class AchievementTest extends ApiTestBase {
    @Autowired Achievements achievements;
    @Autowired TransactionTemplate transaction;
    @Autowired Notifier notifier;

    private int points(UserDetails who) throws Exception {
        return get(who, "/api/me/points").is(200).at("/points").asInt();
    }

    private JsonNode badge(UserDetails who, String key) throws Exception {
        return StreamSupport.stream(get(who, "/api/me/points").is(200).at("/badges").spliterator(), false)
                .filter(b -> b.path("key").asText().equals(key)).findFirst().orElseThrow();
    }

    private int notices(UserDetails who, String key) {
        return db.sql("SELECT COUNT(*) FROM notifications WHERE user_id = ? AND dedupe_key = ?").params(id(who), key)
                .query(Integer.class).single();
    }

    @Test
    void aCompletionCountsOnceHoweverOftenItIsReported() throws Exception {
        track(ada, "hades", "COMPLETED", 40);
        int once = points(ada);
        // 100 for the game and 50 for the first badge.
        assertThat(once).isEqualTo(150);
        patch(ada, "/api/library/hades", "{\"status\": \"COMPLETED\"}").is(200);
        achievements.refresh(id(ada));
        achievements.refresh(id(ada));
        assertThat(points(ada)).isEqualTo(once);
        assertThat(notices(ada, "badge:first-finish")).isOne();
        assertThat(notices(ada, "level:2")).isOne();
        assertThat(badge(ada, "first-finish").path("earnedAt").isNull()).isFalse();
    }

    @Test
    void takingACompletionBackTakesThePointsBackAndNothingIsFarmed() throws Exception {
        track(ada, "hades", "COMPLETED", 0);
        assertThat(points(ada)).isEqualTo(150);
        for (int i = 0; i < 3; i++) {
            patch(ada, "/api/library/hades", "{\"status\": \"ON_HOLD\"}").is(200);
            assertThat(points(ada)).isZero();
            assertThat(badge(ada, "first-finish").path("earnedAt").isNull()).isTrue();
            patch(ada, "/api/library/hades", "{\"status\": \"COMPLETED\"}").is(200);
            assertThat(points(ada)).isEqualTo(150);
        }
        assertThat(notices(ada, "badge:first-finish")).isOne();
        delete(ada, "/api/library/hades").is(204);
        assertThat(points(ada)).isZero();
    }

    @Test
    void aJobThatFailsHalfwayLeavesNothingBehindAndCanRunAgain() throws Exception {
        track(ada, "hades", "COMPLETED", 0);
        db.sql("DELETE FROM xp_events WHERE user_id = ?").param(id(ada)).update();
        db.sql("DELETE FROM badges WHERE user_id = ?").param(id(ada)).update();
        db.sql("DELETE FROM notifications WHERE user_id = ?").param(id(ada)).update();
        assertThatThrownBy(() -> transaction.executeWithoutResult(status -> {
            achievements.refresh(id(ada));
            throw new IllegalStateException("the power went out");
        })).isInstanceOf(IllegalStateException.class);
        achievements.refresh(id(ada));
        achievements.refresh(id(ada));
        assertThat(db.sql("SELECT COUNT(*) FROM xp_events WHERE user_id = ? AND event_key = 'finish:hades'").param(id(ada))
                .query(Integer.class).single()).isOne();
        assertThat(notices(ada, "badge:first-finish")).isOne();
    }

    @Test
    void finishingManyGamesInOneDayStopsEarningButStillCountsForBadges() throws Exception {
        for (String slug : new String[] {"hades", "elden-ring", "celeste", "stray", "sekiro"}) {
            track(ada, slug, "COMPLETED", 0);
            // Added as finished has no date, so give it one.
            db.sql("UPDATE playthroughs SET completed_on = ? WHERE entry_id IN (SELECT id FROM library_entries WHERE user_id = ?)")
                    .params(LocalDate.now(ZoneOffset.UTC), id(ada)).update();
        }
        get(ada, "/api/me/points").is(200);
        assertThat(db.sql("SELECT COUNT(*) FROM xp_events WHERE user_id = ? AND event_key LIKE 'finish:%' AND revoked_at IS NULL")
                .param(id(ada)).query(Integer.class).single()).isEqualTo(3);
        assertThat(badge(ada, "five-finishes").path("progress").asInt()).isEqualTo(5);
        assertThat(badge(ada, "five-finishes").path("earnedAt").isNull()).isFalse();
    }

    @Test
    void reviewsOnlyEarnPointsForGamesThatWerePlayed() throws Exception {
        String review = """
                {"rating": 4, "vibe": "🔥 Peak", "authorName": "x", "body": "Worth every single minute of it.",
                 "containsSpoilers": false, "asPlayer": true}""";
        track(ada, "hades", "CURRENTLY_PLAYING", 12);
        post(ada, "/api/games/hades/reviews", review).is(201);
        post(ada, "/api/games/celeste/reviews", review).is(201);
        assertThat(points(ada)).isEqualTo(20);
        assertThat(badge(ada, "three-reviews").path("progress").asInt()).isOne();
    }

    @Test
    void aChallengeIsJoinedFirstAndBeatenOnce() throws Exception {
        YearMonth month = YearMonth.now(ZoneOffset.UTC);
        String key = month + ":hard";
        put(ada, "/api/me/challenges/" + month.minusMonths(1) + ":hard", "{}").is(404);
        put(ada, "/api/me/challenges/2026-01:nonsense", "{}").is(404);
        assertThat(put(ada, "/api/me/challenges/" + key, "{}").is(200).at("/challenges/1/joined").asBoolean()).isTrue();
        put(ada, "/api/me/challenges/" + key, "{}").is(200);

        // Finished before joining: too early.
        track(ada, "sekiro", "CURRENTLY_PLAYING", 5);
        patch(ada, "/api/library/sekiro", "{\"status\": \"COMPLETED\"}").is(200);
        db.sql("UPDATE playthroughs SET completed_on = ?").param(LocalDate.now(ZoneOffset.UTC).minusDays(3)).update();
        assertThat(get(ada, "/api/me/points").at("/challenges/1/beaten").asBoolean()).isFalse();

        track(ada, "elden-ring", "CURRENTLY_PLAYING", 5);
        patch(ada, "/api/library/elden-ring", "{\"status\": \"COMPLETED\"}").is(200);
        assertThat(get(ada, "/api/me/points").at("/challenges/1/beaten").asBoolean()).isTrue();
        int points = points(ada);
        // Leaving one that is beaten keeps it.
        assertThat(delete(ada, "/api/me/challenges/" + key).is(200).at("/points").asInt()).isEqualTo(points);
        assertThat(get(ben, "/api/me/points").at("/challenges/1/joined").asBoolean()).isFalse();
    }

    @Test
    void theLeaderboardHoldsOnlyWhoTakesPartAndCountsNoHoursAndNoUndatedGames() throws Exception {
        UserDetails cleo = register("cleo");
        for (UserDetails who : new UserDetails[] {ada, ben, cleo}) {
            track(who, "hades", "CURRENTLY_PLAYING", who == ada ? 900 : 1);
            patch(who, "/api/library/hades", "{\"status\": \"COMPLETED\"}").is(200);
            track(who, "celeste", "COMPLETED", 500);
            get(who, "/api/me/points").is(200);
        }
        assertThat(get(ada, "/api/me/leaderboard").is(200).at("/places")).isEmpty();
        for (UserDetails who : new UserDetails[] {ada, ben}) {
            patch(who, "/api/me/settings", "{\"leaderboard\": true}").is(200);
        }
        JsonNode board = get(ada, "/api/me/leaderboard").is(200).json();
        assertThat(board.path("places")).hasSize(2);
        for (JsonNode place : board.path("places")) {
            // A tie: both are first, and the game without a date counts for neither.
            assertThat(place.path("rank").asInt()).isOne();
            assertThat(place.path("points").asInt()).isEqualTo(100);
        }
        assertThat(get(cleo, "/api/me/leaderboard").at("/takingPart").asBoolean()).isFalse();
        assertThat(get(ada, "/api/me/leaderboard?who=friends").at("/places")).hasSize(1);
        db.sql("INSERT INTO friendships (low_id, high_id, requested_by, accepted_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP(6))")
                .params(Math.min(id(ada), id(ben)), Math.max(id(ada), id(ben)), id(ada)).update();
        assertThat(get(ada, "/api/me/leaderboard?who=friends&window=year").at("/places")).hasSize(2);
        post(ben, "/api/me/people/ada/block", "{}").is(200);
        assertThat(get(ada, "/api/me/leaderboard").at("/places")).hasSize(1);
        get(null, "/api/me/leaderboard").is(401);
    }

    @Test
    void howRareABadgeIsStaysUnsaidWithoutEnoughPlayers() throws Exception {
        track(ada, "hades", "COMPLETED", 0);
        points(ada);
        JsonNode all = get(null, "/api/achievements").is(200).json();
        assertThat(all).hasSizeGreaterThan(10);
        assertThat(all.at("/0/share").isNull()).isTrue();
    }

    @Test
    void ownAchievementsAreMarkedAsTypedInAndSteamsCantBeChanged() throws Exception {
        String url = "/api/me/achievements/hades";
        assertThat(post(ada, url, "{\"name\": \"Is There No Escape\", \"unlocked\": true}").is(200).at("/0/source").asText()).isEqualTo("PLAYER");
        post(ada, url, "{\"name\": \"is there  no escape\", \"unlocked\": false}").is(409);
        post(ada, url, "{\"name\": \" \", \"unlocked\": false}").is(400);
        post(ada, "/api/me/achievements/not-a-game", "{\"name\": \"x\", \"unlocked\": false}").is(404);
        db.sql("INSERT INTO game_achievements (user_id, game_slug, source, external_id, name) VALUES (?, 'hades', 'STEAM', 'A1', 'From Steam')")
                .param(id(ada)).update();
        long steam = db.sql("SELECT id FROM game_achievements WHERE source = 'STEAM'").query(Long.class).single();
        put(ada, url + "/" + steam, "{\"unlocked\": true}").is(404);
        long own = db.sql("SELECT id FROM game_achievements WHERE source = 'PLAYER'").query(Long.class).single();
        delete(ben, url + "/" + own).is(404);
        assertThat(get(ben, url).is(200).json()).isEmpty();
        delete(ada, url + "/" + own).is(200);
        // None of it earns points.
        assertThat(points(ada)).isZero();
    }

    /** On MySQL this ended in a deadlock: the points job holds the player's row while it adds a notice. */
    @Test
    void twoNoticesAtOnceDontBlockEachOther() throws Exception {
        long user = id(ada);
        var other = java.util.concurrent.CompletableFuture.runAsync(() -> {
            for (int i = 0; i < 150; i++) {
                notifier.send(user, Notifier.SYNC, "a" + i, "A", null);
            }
        });
        for (int i = 0; i < 150; i++) {
            String key = "b" + i;
            transaction.executeWithoutResult(status -> {
                db.sql("SELECT id FROM users WHERE id = ? FOR UPDATE").param(user).query(Long.class).single();
                notifier.send(user, Notifier.PROGRESS, key, "B", null);
            });
        }
        other.get();
        assertThat(db.sql("SELECT COUNT(*) FROM notifications WHERE user_id = ?").param(user).query(Integer.class).single()).isEqualTo(300);
    }
}
