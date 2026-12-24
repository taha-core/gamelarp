package com.gamelarp;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Replays, playtime, Undo, tags, collections, bulk changes and files (group 03 and 05). */
class LibraryPlusTest extends ApiTestBase {
    private static final LocalDate TODAY = LocalDate.now(ZoneOffset.UTC);

    @Autowired com.gamelarp.library.LibraryService service;

    @Test
    void theFirstVersionOfTheSiteStillGetsWhatItKnows() throws Exception {
        track(ada, "hades", "CURRENTLY_PLAYING", 12);
        JsonNode e = entry(ada, "hades");
        assertThat(e.path("status").asText()).isEqualTo("CURRENTLY_PLAYING");
        assertThat(e.path("hoursPlayed").asInt()).isEqualTo(12);
        assertThat(e.has("notes") && e.has("addedAt") && e.has("updatedAt")).isTrue();
        // Its own Undo: delete, then add again with the same values.
        delete(ada, "/api/library/hades").is(204);
        track(ada, "hades", "CURRENTLY_PLAYING", 12);
        assertThat(entry(ada, "hades").path("hoursPlayed").asInt()).isEqualTo(12);
    }

    @Test
    void aReplayKeepsTheFirstCompletion() throws Exception {
        track(ada, "hades", "CURRENTLY_PLAYING", 20);
        patch(ada, "/api/library/hades", "{\"replaying\": true}").is(409);
        patch(ada, "/api/library/hades", "{\"status\": \"COMPLETED\", \"completion\": \"FULL\"}").is(200);
        JsonNode replay = patch(ada, "/api/library/hades", "{\"replaying\": true}").is(200).json();
        assertThat(replay.path("status").asText()).isEqualTo("CURRENTLY_PLAYING");
        assertThat(replay.path("replaying").asBoolean()).isTrue();
        assertThat(replay.at("/runs/0/completed").asBoolean()).isTrue();
        assertThat(replay.at("/runs/0/kind").asText()).isEqualTo("FULL");
        assertThat(replay.at("/runs/0/completedOn").asText()).isEqualTo(TODAY.toString());
        // Twice is still one replay, and stopping it goes back to finished.
        assertThat(patch(ada, "/api/library/hades", "{\"replaying\": true}").json().path("runs")).hasSize(2);
        JsonNode stopped = patch(ada, "/api/library/hades", "{\"replaying\": false}").json();
        assertThat(stopped.path("status").asText()).isEqualTo("COMPLETED");
        assertThat(stopped.path("runs")).hasSize(1);
    }

    @Test
    void movingAFinishedGameBackToPlayingTakesTheCompletionBackOnce() throws Exception {
        track(ada, "hades", "CURRENTLY_PLAYING", 0);
        for (int i = 0; i < 3; i++) {
            patch(ada, "/api/library/hades", "{\"status\": \"COMPLETED\"}").is(200);
            patch(ada, "/api/library/hades", "{\"status\": \"CURRENTLY_PLAYING\"}").is(200);
        }
        assertThat(entry(ada, "hades").path("runs")).hasSize(1);
        assertThat(entry(ada, "hades").at("/runs/0/completed").asBoolean()).isFalse();
    }

    @Test
    void aGameAddedAsFinishedHasNoCompletionDate() throws Exception {
        track(ada, "hades", "COMPLETED", 30);
        JsonNode e = entry(ada, "hades");
        assertThat(e.at("/runs/0/completed").asBoolean()).isTrue();
        assertThat(e.at("/runs/0/completedOn").isNull()).isTrue();
        long run = e.at("/runs/0/id").asLong();
        patch(ada, "/api/library/hades/runs/" + run, "{\"kind\": \"FULL\", \"completedOn\": \"2024-02-29\"}").is(200);
        assertThat(entry(ada, "hades").at("/runs/0/completedOn").asText()).isEqualTo("2024-02-29");
        patch(ada, "/api/library/hades/runs/" + run, "{\"kind\": \"FULL\", \"completedOn\": \"2999-01-01\"}").is(400);
        patch(ben, "/api/library/hades/runs/" + run, "{\"kind\": \"MAIN\"}").is(404);
    }

    @Test
    void fortyHoursPlusAOneHourSessionIsFortyOne() throws Exception {
        track(ada, "hades", "CURRENTLY_PLAYING", 40);
        JsonNode e = post(ada, "/api/library/hades/sessions", "{\"playedOn\": \"%s\", \"minutes\": 60}".formatted(TODAY)).is(200).json();
        assertThat(e.path("hoursPlayed").asInt()).isEqualTo(41);
        assertThat(e.path("undatedMinutes").asInt()).isEqualTo(40 * 60);
        assertThat(e.path("lastPlayedOn").asText()).isEqualTo(TODAY.toString());
        // A note is not playing.
        patch(ada, "/api/library/hades", "{\"notes\": \"Again\"}").is(200);
        assertThat(get(ada, "/api/library/sessions").json()).hasSize(1);
        assertThat(entry(ada, "hades").path("hoursPlayed").asInt()).isEqualTo(41);
    }

    @Test
    void sessionsCanBeCorrectedAndTheTotalFollows() throws Exception {
        track(ada, "hades", "CURRENTLY_PLAYING", 10);
        post(ada, "/api/library/hades/sessions", "{\"playedOn\": \"%s\", \"minutes\": 120}".formatted(TODAY.minusDays(3))).is(200);
        long session = get(ada, "/api/library/sessions").at("/0/id").asLong();
        put(ada, "/api/library/hades/sessions/" + session, "{\"playedOn\": \"%s\", \"minutes\": 180}".formatted(TODAY.minusDays(4))).is(200);
        assertThat(entry(ada, "hades").path("hoursPlayed").asInt()).isEqualTo(13);
        // The total can't go under what is on dated sessions.
        assertThat(patch(ada, "/api/library/hades", "{\"hoursPlayed\": 2}").is(409).message()).contains("3h");
        patch(ada, "/api/library/hades", "{\"hoursPlayed\": 5}").is(200);
        assertThat(entry(ada, "hades").path("undatedMinutes").asInt()).isEqualTo(120);
        post(ada, "/api/library/hades/sessions", "{\"playedOn\": \"2999-01-01\", \"minutes\": 60}").is(400);
        put(ben, "/api/library/hades/sessions/" + session, "{\"playedOn\": \"2024-01-01\", \"minutes\": 1}").is(404);
        delete(ada, "/api/library/hades/sessions/" + session).is(200);
        assertThat(entry(ada, "hades").path("hoursPlayed").asInt()).isEqualTo(2);
    }

    @Test
    void theHourButtonsUseTodayAndTakeItBack() throws Exception {
        track(ada, "hades", "CURRENTLY_PLAYING", 1);
        String day = "\"day\": \"" + TODAY + "\"";
        post(ada, "/api/library/hades/nudge", "{\"hours\": 1, " + day + "}").is(200);
        JsonNode e = post(ada, "/api/library/hades/nudge", "{\"hours\": 1, " + day + "}").is(200).json();
        assertThat(e.path("hoursPlayed").asInt()).isEqualTo(3);
        assertThat(get(ada, "/api/library/sessions").json()).hasSize(1);
        for (int left = 2; left >= 0; left--) {
            e = post(ada, "/api/library/hades/nudge", "{\"hours\": -1, " + day + "}").is(200).json();
            assertThat(e.path("hoursPlayed").asInt()).isEqualTo(left);
        }
        assertThat(get(ada, "/api/library/sessions").json()).isEmpty();
        post(ada, "/api/library/hades/nudge", "{\"hours\": -1, " + day + "}").is(409);
    }

    @Test
    void undoBringsBackEverythingThatBelongedToTheGame() throws Exception {
        track(ada, "hades", "COMPLETED", 20);
        post(ada, "/api/library/hades/sessions", "{\"playedOn\": \"%s\", \"minutes\": 60}".formatted(TODAY)).is(200);
        patch(ada, "/api/library/hades", "{\"replaying\": true, \"notes\": \"Heat 8\"}").is(200);
        long tag = post(ada, "/api/me/tags", "{\"name\": \"Roguelikes\"}").at("/tags/0/id").asLong();
        long list = post(ada, "/api/me/collections", "{\"name\": \"Best\"}").at("/collections/0/id").asLong();
        bulk(ada, "COLLECT", list, "celeste", "hades", "stray");
        bulk(ada, "TAG", tag, "hades");
        JsonNode before = entry(ada, "hades");

        delete(ada, "/api/library/hades").is(204);
        assertThat(entry(ada, "hades").isMissingNode()).isTrue();
        assertThat(slugs(get(ada, "/api/me/shelf").at("/collections/0/games"))).containsExactly("celeste", "stray");
        assertThat(get(ada, "/api/me/shelf").at("/tags/0/games")).isEmpty();
        assertThat(get(ada, "/api/library/sessions").json()).isEmpty();

        post(ada, "/api/library/hades/restore", null).is(200);
        JsonNode after = entry(ada, "hades");
        assertThat(after.path("addedAt")).isEqualTo(before.path("addedAt"));
        assertThat(after.path("runs")).isEqualTo(before.path("runs"));
        assertThat(after.path("hoursPlayed").asInt()).isEqualTo(21);
        assertThat(slugs(get(ada, "/api/me/shelf").at("/collections/0/games"))).containsExactly("celeste", "hades", "stray");
        assertThat(slugs(get(ada, "/api/me/shelf").at("/tags/0/games"))).containsExactly("hades");
        post(ben, "/api/library/hades/restore", null).is(404);
    }

    @Test
    void favouritesAndWishlistNeverTouchProgress() throws Exception {
        track(ada, "hades", "COMPLETED", 20);
        patch(ada, "/api/library/hades", "{\"notes\": \"Mine\"}").is(200);
        JsonNode before = entry(ada, "hades");
        patch(ada, "/api/me/marks/hades", "{\"wishlist\": true, \"favourite\": true}").is(200);
        JsonNode mark = patch(ada, "/api/me/marks/hades", "{\"wishlist\": false}").at("/marks/0");
        assertThat(entry(ada, "hades")).isEqualTo(before);
        assertThat(mark.path("favourite").asBoolean()).isTrue();
        // Nobody said whether it is owned, so it stays unknown.
        assertThat(mark.path("owned").isNull()).isTrue();
        assertThat(patch(ada, "/api/me/marks/hades", "{\"owned\": \"NO\"}").at("/marks/0/owned").asBoolean(true)).isFalse();
        assertThat(get(ben, "/api/me/shelf").at("/marks")).isEmpty();
        get(null, "/api/me/shelf").is(401);
    }

    @Test
    void tagsAndCollectionsCanBeRenamedMergedOrderedAndDeletedWithoutLosingGames() throws Exception {
        track(ada, "hades", "CURRENTLY_PLAYING", 5);
        long cosy = post(ada, "/api/me/tags", "{\"name\": \"Cosy\"}").at("/tags/0/id").asLong();
        post(ada, "/api/me/tags", "{\"name\": \"cosy\"}").is(200);
        assertThat(get(ada, "/api/me/shelf").at("/tags")).hasSize(1);
        long short_ = id(post(ada, "/api/me/tags", "{\"name\": \"Short\"}").at("/tags"), "Short");
        bulk(ada, "TAG", cosy, "hades", "stray");
        bulk(ada, "TAG", short_, "hades", "celeste");
        patch(ada, "/api/me/tags/" + cosy, "{\"name\": \"short\"}").is(409);
        JsonNode merged = post(ada, "/api/me/tags/" + cosy + "/merge", "{\"into\": %d}".formatted(short_)).is(200).at("/tags");
        assertThat(merged).hasSize(1);
        assertThat(slugs(merged.at("/0/games"))).containsExactlyInAnyOrder("hades", "celeste", "stray");
        delete(ben, "/api/me/tags/" + short_).is(404);

        long list = post(ada, "/api/me/collections", "{\"name\": \"Weekend\", \"description\": \"Two evenings\"}").at("/collections/0/id").asLong();
        bulk(ada, "COLLECT", list, "hades", "stray", "celeste");
        JsonNode ordered = put(ada, "/api/me/collections/" + list + "/order", "{\"games\": [\"celeste\", \"hades\"]}").is(200).at("/collections/0/games");
        assertThat(slugs(ordered)).containsExactly("celeste", "hades", "stray");
        put(ben, "/api/me/collections/" + list + "/order", "{\"games\": []}").is(404);
        delete(ada, "/api/me/collections/" + list).is(200);
        delete(ada, "/api/me/tags/" + short_).is(200);
        assertThat(entry(ada, "hades").path("hoursPlayed").asInt()).isEqualTo(5);
    }

    @Test
    void bulkChangesReportWhatFailedAndSaveTheRest() throws Exception {
        track(ada, "hades", "CURRENTLY_PLAYING", 1);
        track(ada, "stray", "CURRENTLY_PLAYING", 1);
        track(ben, "celeste", "CURRENTLY_PLAYING", 1);
        JsonNode result = post(ada, "/api/me/bulk", """
                {"games": ["hades", "celeste", "stray", "hades"], "action": "STATUS", "value": "ON_HOLD"}""").is(200).json();
        assertThat(slugs(result.path("done"))).containsExactly("hades", "stray");
        assertThat(result.at("/failed/0/gameSlug").asText()).isEqualTo("celeste");
        assertThat(entry(ben, "celeste").path("status").asText()).isEqualTo("CURRENTLY_PLAYING");
        post(ada, "/api/me/bulk", "{\"games\": [\"hades\"], \"action\": \"STATUS\", \"value\": \"NOPE\"}").is(400);
    }

    @Test
    void theSameFileTwiceChangesNothingTheSecondTime() throws Exception {
        track(ada, "hades", "COMPLETED", 20);
        post(ada, "/api/library/hades/sessions", "{\"playedOn\": \"2025-05-01\", \"minutes\": 90}").is(200);
        patch(ada, "/api/library/hades", "{\"replaying\": true, \"notes\": \"=HYPERLINK(1)\"}").is(200);
        patch(ada, "/api/me/marks/stray", "{\"wishlist\": true}").is(200);
        for (String format : new String[] {"json", "csv"}) {
            String file = get(ada, "/api/me/library-file?format=" + format).is(200).json().toString();
            String content = format.equals("json") ? file : get(ada, "/api/me/library-file?format=csv").json().asText();
            if (format.equals("csv")) {
                assertThat(content).contains("'=HYPERLINK(1)");
            }
            JsonNode back = importFile(ada, format, content, "OVERWRITE", false);
            assertThat(back.path("summary").toString()).as(format + ": own file").isEqualTo("{\"UNCHANGED\":2}");
            assertThat(importFile(ben, format, content, "MERGE", true).path("summary").toString()).isEqualTo("{\"ADDED\":2}");
            assertThat(get(ben, "/api/library").json()).as("a preview saves nothing").isEmpty();
            assertThat(importFile(ben, format, content, "MERGE", false).path("summary").toString()).isEqualTo("{\"ADDED\":2}");
            assertThat(importFile(ben, format, content, "MERGE", false).path("summary").toString()).isEqualTo("{\"UNCHANGED\":2}");
            JsonNode copy = entry(ben, "hades");
            assertThat(copy.path("hoursPlayed").asInt()).isEqualTo(entry(ada, "hades").path("hoursPlayed").asInt());
            assertThat(copy.path("notes").asText()).isEqualTo("=HYPERLINK(1)");
            delete(ben, "/api/library/hades").is(204);
            patch(ben, "/api/me/marks/stray", "{\"wishlist\": false}").is(200);
        }
    }

    @Test
    void importsKeepWhatIsThereAskAboutUnclearTitlesAndNameBadRows() throws Exception {
        track(ada, "hades", "CURRENTLY_PLAYING", 50);
        String csv = """
                title,status,hours,notes
                Hades,Completed,10,"From, the ""file\"""
                Dark Souls Remas,COMPLETED,5,
                Definitely Not A Game,COMPLETED,5,
                Stray,FINISHED,5,
                Celeste,COMPLETED,lots,
                Sekiro,PLAN_TO_PLAY,,
                """;
        JsonNode report = importFile(ada, "csv", csv, "MERGE", false);
        assertThat(report.at("/rows/0/outcome").asText()).isEqualTo("UPDATED");
        assertThat(report.at("/rows/1/outcome").asText()).isEqualTo("CHOOSE");
        assertThat(report.at("/rows/2/outcome").asText()).isEqualTo("FAILED");
        assertThat(report.at("/rows/3/message").asText()).contains("FINISHED");
        assertThat(report.at("/rows/4/message").asText()).contains("whole number");
        // Merging filled in the note and kept the hours and the status.
        assertThat(entry(ada, "hades").path("hoursPlayed").asInt()).isEqualTo(50);
        assertThat(entry(ada, "hades").path("status").asText()).isEqualTo("CURRENTLY_PLAYING");
        assertThat(entry(ada, "hades").path("notes").asText()).isEqualTo("From, the \"file\"");
        assertThat(entry(ada, "dark-souls").isMissingNode()).isTrue();

        post(ada, "/api/me/library-file", mapper.writeValueAsString(java.util.Map.of("format", "csv", "content", csv,
                "policy", "OVERWRITE", "preview", false, "choices", java.util.Map.of("2", "dark-souls")))).is(200);
        assertThat(entry(ada, "dark-souls").path("hoursPlayed").asInt()).isEqualTo(5);
        assertThat(entry(ada, "hades").path("hoursPlayed").asInt()).isEqualTo(10);
        assertThat(entry(ada, "hades").at("/runs/0/completedOn").isNull()).isTrue();
        post(ada, "/api/me/library-file", "{\"format\": \"json\", \"content\": \"[1]\", \"preview\": true}").is(400);
    }

    @Test
    void aFileCannotBringImpossibleDaysOrEmptyRows() throws Exception {
        JsonNode report = importFile(ada, "json", """
                {"format": "gamelarp-library", "version": 1, "games": [null,
                  {"slug": "hades", "status": "COMPLETED", "playthroughs": [{"run": 1, "completion": "MAIN", "completedOn": "2999-01-01"}]},
                  {"slug": "stray", "status": "COMPLETED", "sessions": [null]},
                  {"slug": "celeste", "status": "COMPLETED", "sessions": [{"playedOn": "0024-05-01", "minutes": 60}]},
                  {"slug": "sekiro", "status": "COMPLETED", "playthroughs": [{"run": 1, "completion": "MAIN", "completedOn": "2025-02-01"}]}]}""",
                "MERGE", false);
        assertThat(report.path("summary").toString()).isEqualTo("{\"ADDED\":1,\"FAILED\":4}");
        assertThat(report.at("/rows/1/message").asText()).isEqualTo("A playthrough needs days in the past");
        assertThat(get(ada, "/api/library").json()).hasSize(1);
    }

    /** Pages sort by the last change, so saving the same thing again must not count as one. */
    @Test
    void savingWithoutAChangeKeepsTheDateOfTheLastOne() throws Exception {
        track(ada, "hades", "CURRENTLY_PLAYING", 5);
        String before = entry(ada, "hades").path("updatedAt").asText();
        patch(ada, "/api/library/hades", "{\"notes\": \"\"}").is(200);
        assertThat(entry(ada, "hades").path("updatedAt").asText()).isEqualTo(before);
        patch(ada, "/api/library/hades", "{\"notes\": \"Harder than it looks\"}").is(200);
        assertThat(entry(ada, "hades").path("updatedAt").asText()).isGreaterThan(before);
    }

    @Test
    void aConnectedAccountNeverReplacesTheTimeAPlayerEntered() throws Exception {
        track(ada, "hades", "CURRENTLY_PLAYING", 40);
        service.providerTime(id(ada), "hades", "STEAM", 100 * 60, false);
        JsonNode e = entry(ada, "hades");
        assertThat(e.path("hoursPlayed").asInt()).isEqualTo(40);
        assertThat(e.path("timeConflict").asBoolean()).isTrue();
        assertThat(patch(ada, "/api/library/hades", "{\"timeSource\": \"PROVIDER\"}").json().path("hoursPlayed").asInt()).isEqualTo(100);
        assertThat(patch(ada, "/api/library/hades", "{\"timeSource\": \"BOTH\"}").json().path("hoursPlayed").asInt()).isEqualTo(140);
        // Corrected by hand, then synced again: the correction stays.
        patch(ada, "/api/library/hades", "{\"hoursPlayed\": 90}").is(200);
        service.providerTime(id(ada), "hades", "STEAM", 105 * 60, false);
        assertThat(entry(ada, "hades").path("hoursPlayed").asInt()).isEqualTo(90);
        assertThat(entry(ada, "hades").path("timeConflict").asBoolean()).isFalse();
        service.dropProvider(id(ada), "STEAM");
        assertThat(entry(ada, "hades").path("hoursPlayed").asInt()).isEqualTo(90);
        track(ben, "stray", "CURRENTLY_PLAYING", 0);
        patch(ben, "/api/library/stray", "{\"timeSource\": \"PROVIDER\"}").is(409);
    }

    @Test
    void aTotalChangedByTheOldServerWins() throws Exception {
        track(ada, "hades", "CURRENTLY_PLAYING", 40);
        db.sql("UPDATE library_entries SET hours_played = 55 WHERE user_id = ?").param(id(ada)).update();
        JsonNode e = post(ada, "/api/library/hades/sessions", "{\"playedOn\": \"%s\", \"minutes\": 60}".formatted(TODAY)).json();
        assertThat(e.path("hoursPlayed").asInt()).isEqualTo(56);
    }

    private JsonNode importFile(org.springframework.security.core.userdetails.UserDetails as, String format, String content,
                                String policy, boolean preview) throws Exception {
        return post(as, "/api/me/library-file", mapper.writeValueAsString(
                java.util.Map.of("format", format, "content", content, "policy", policy, "preview", preview))).is(200).json();
    }

    private void bulk(org.springframework.security.core.userdetails.UserDetails as, String action, long value, String... games) throws Exception {
        JsonNode result = post(as, "/api/me/bulk", mapper.writeValueAsString(
                java.util.Map.of("games", games, "action", action, "value", String.valueOf(value)))).is(200).json();
        assertThat(result.path("failed")).isEmpty();
    }

    private static java.util.List<String> slugs(JsonNode list) {
        return StreamSupport.stream(list.spliterator(), false).map(JsonNode::asText).toList();
    }

    private static long id(JsonNode list, String name) {
        return StreamSupport.stream(list.spliterator(), false).filter(n -> n.path("name").asText().equals(name))
                .findFirst().orElseThrow().path("id").asLong();
    }
}
