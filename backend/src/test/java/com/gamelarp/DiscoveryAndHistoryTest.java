package com.gamelarp;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

/** Ratings, the private PC profile, sharing by link, the yearly recap and "What should I play next?". */
class DiscoveryAndHistoryTest extends ApiTestBase {
    private final LocalDate today = LocalDate.now(ZoneOffset.UTC);

    private void session(String slug, LocalDate day, int minutes) throws Exception {
        post(ada, "/api/library/" + slug + "/sessions", """
                {"playedOn": "%s", "minutes": %d, "note": "secret plan"}""".formatted(day, minutes)).is(200);
    }

    @Test
    void ratingsCountOnlyPublishedReviews() throws Exception {
        for (int stars : new int[] {5, 2, 1}) {
            db.sql("INSERT INTO reviews (game_slug, author_name, rating, vibe, body, is_published) VALUES ('hades', 'A', ?, '🔥 Peak', ?, ?)")
                    .params(stars, "Long enough to be a review.", stars > 1).update();
        }
        var ratings = get(null, "/api/ratings").is(200).json();
        assertThat(ratings).hasSize(1);
        assertThat(ratings.at("/hades/average").asDouble()).isEqualTo(3.5);
        assertThat(ratings.at("/hades/count").asInt()).isEqualTo(2);
    }

    @Test
    void aPcBelongsToOnePlayer() throws Exception {
        get(null, "/api/me/pc").is(401);
        put(ada, "/api/me/pc", """
                {"os": "Windows 11", "cpu": "Core i5-8400", "gpu": "GeForce GTX 1060", "ramGb": 16}""").is(200);
        assertThat(get(ada, "/api/me/pc").json().path("gpu").asText()).isEqualTo("GeForce GTX 1060");
        assertThat(get(ada, "/api/me/pc").json().path("vramGb").isNull()).isTrue();
        assertThat(get(ben, "/api/me/pc").json().path("gpu").asText()).isEmpty();
        put(ada, "/api/me/pc", "{\"ramGb\": -4}").is(400);
        delete(ada, "/api/me/pc").is(200);
        assertThat(get(ada, "/api/me/pc").json().path("cpu").asText()).isEmpty();
    }

    @Test
    void aRecapOnlyKnowsWhatHasADate() throws Exception {
        track(ada, "hades", "CURRENTLY_PLAYING", 40);
        track(ada, "celeste", "COMPLETED", 10);
        LocalDate march = LocalDate.of(today.getYear() - 1, 3, 30);
        session("hades", march, 60);
        session("hades", march.plusDays(1), 90);
        session("celeste", march.plusDays(2), 30);
        session("hades", today, 25);

        var recap = get(ada, "/api/me/recap?year=" + march.getYear()).is(200).json();
        assertThat(recap.path("minutes").asInt()).isEqualTo(180);
        assertThat(recap.path("days").asInt()).isEqualTo(3);
        assertThat(recap.at("/months/2").asInt()).isEqualTo(150);
        assertThat(recap.at("/months/3").asInt()).isEqualTo(30);
        assertThat(recap.at("/topGames/0/gameSlug").asText()).isEqualTo("hades");
        assertThat(recap.at("/streak/days").asInt()).isEqualTo(3);
        assertThat(recap.at("/longest/minutes").asInt()).isEqualTo(90);
        assertThat(recap.path("finished")).as("nobody knows when celeste was finished").isEmpty();
        assertThat(recap.path("undatedFinished").asInt()).isEqualTo(1);
        assertThat(recap.path("undatedMinutes").asInt()).isEqualTo(50 * 60);
        assertThat(recap.path("years")).hasSize(2);
        assertThat(get(ben, "/api/me/recap?year=" + march.getYear()).json().path("minutes").asInt()).isZero();
    }

    @Test
    void aSharedRecapShowsOnlyThePickedPartsUntilItIsTakenBack() throws Exception {
        track(ada, "hades", "CURRENTLY_PLAYING", 0);
        session("hades", today, 60);
        get(ada, "/api/me/recap/share").is(204);
        String picked = "{\"year\": " + today.getYear() + ", \"parts\": [\"time\", \"genres\"]}";
        var preview = post(ada, "/api/me/recap/preview", picked).is(200).json();
        assertThat(preview.has("topGames") || preview.has("name")).isFalse();

        String token = post(ada, "/api/me/recap/share", picked).is(200).json().path("token").asText();
        var page = get(null, "/api/shared/" + token).is(200).json();
        assertThat(page.at("/content/minutes").asInt()).isEqualTo(60);
        assertThat(page.toString()).doesNotContain("ada", "hades", "secret plan");

        // A fixed copy: playing on doesn't change it.
        session("hades", today, 60);
        assertThat(get(null, "/api/shared/" + token).at("/content/minutes").asInt()).isEqualTo(60);

        db.sql("INSERT INTO player_blocks (user_id, other_id, kind) VALUES (?, ?, 'BLOCK')").params(id(ada), id(ben)).update();
        get(ben, "/api/shared/" + token).is(404);
        delete(ada, "/api/me/recap/share").is(204);
        get(null, "/api/shared/" + token).is(404);
        post(ada, "/api/me/recap/share", "{\"year\": 2026, \"parts\": [\"name\"]}").is(400);
    }

    @Test
    void aSharedCollectionClosesWhenItBecomesPrivate() throws Exception {
        var shelf = post(ada, "/api/me/collections", "{\"name\": \"Rainy days\", \"visibility\": \"PUBLIC\"}").is(200).json();
        long id = shelf.at("/collections/0/id").asLong();
        put(ada, "/api/me/collections/" + id + "/games/hades", null);
        String token = put(ada, "/api/me/collections/" + id + "/share", "{\"shared\": true}").is(200)
                .at("/collections/0/shareToken").asText();
        assertThat(get(null, "/api/shared/" + token).is(200).json().path("name").asText()).isEqualTo("Rainy days");
        patch(ada, "/api/me/collections/" + id, "{\"visibility\": \"PRIVATE\"}").is(200);
        get(null, "/api/shared/" + token).is(404);
    }

    @Test
    void eventsAreAPlayersOwnAndHoldNoNotes() throws Exception {
        track(ada, "hades", "PLAN_TO_PLAY", 0);
        patch(ada, "/api/library/hades", "{\"status\": \"COMPLETED\", \"notes\": \"secret plan\"}").is(200);
        var events = get(ada, "/api/me/events").is(200).json();
        assertThat(events).hasSize(2);
        assertThat(events.at("/0/detail").asText()).isEqualTo("PLAN_TO_PLAY > COMPLETED");
        assertThat(events.toString()).doesNotContain("secret plan");
        assertThat(get(ada, "/api/me/events?before=" + events.at("/0/id").asLong()).json()).hasSize(1);
        assertThat(get(ben, "/api/me/events").json()).isEmpty();
    }

    @Test
    void picksRememberAnswersAndHiddenGames() throws Exception {
        assertThat(get(ada, "/api/me/picks").is(200).json().path("answers").isNull()).isTrue();
        put(ada, "/api/me/picks", "{\"genres\": [\"action\"], \"time\": \"short\", \"replays\": true}").is(200);
        put(ada, "/api/me/picks/hades", "{\"kind\": \"HIDE\"}").is(200);
        put(ada, "/api/me/picks/hades", "{\"kind\": \"HIDE\"}").is(200);
        var picks = put(ada, "/api/me/picks/celeste", "{\"kind\": \"LESS\"}").is(200).json();
        assertThat(picks.at("/answers/genres/0").asText()).isEqualTo("action");
        assertThat(picks.path("hidden")).hasSize(1);
        assertThat(picks.path("less")).hasSize(1);
        assertThat(get(ben, "/api/me/picks").json().path("hidden")).isEmpty();
        put(ada, "/api/me/picks/nothing", "{\"kind\": \"HIDE\"}").is(404);
        put(ada, "/api/me/picks", "{\"mood\": \"<script>\"}").is(400);
        assertThat(delete(ada, "/api/me/picks").is(200).json().path("hidden")).isEmpty();
    }

    @Test
    void theCsrfTokenCanBeAskedFor() throws Exception {
        // That it equals the cookie is checked in e2e/: MockMvc swaps the cookie store for its own.
        assertThat(get(null, "/api/auth/csrf").is(200).json().path("token").asText()).isNotBlank();
    }
}
