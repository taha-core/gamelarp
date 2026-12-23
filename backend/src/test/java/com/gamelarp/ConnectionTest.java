package com.gamelarp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;

import com.fasterxml.jackson.databind.JsonNode;
import com.gamelarp.connect.SyncJobs;
import java.net.URI;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Steam, Discord, Epic and IGDB against FakeProviders. Nothing here talks to the real ones. */
class ConnectionTest extends ProviderTestBase {
    @Autowired SyncJobs jobs;

    @BeforeEach
    void calm() {
        FAKE.mood = "OK";
        FAKE.steamId = FakeProviders.STEAM_ID;
        FAKE.steamGames = "[]";
        FAKE.achievements.clear();
        FAKE.calls.clear();
    }

    private static String game(int app, String name, int minutes) {
        return "{\"appid\": %d, \"name\": \"%s\", \"playtime_forever\": %d, \"rtime_last_played\": %d}".formatted(app, name, minutes, minutes > 0 ? 1766000000 : 0);
    }

    private static String games(String... games) {
        return "[" + String.join(",", games) + "]";
    }

    /** Presses Connect, logs in at the provider and comes back. Returns the outcome in the address. */
    private String connect(UserDetails as, String provider, Map<String, String> changed) throws Exception {
        MockHttpSession session = new MockHttpSession();
        var started = mvc.perform(MockMvcRequestBuilders.post("/api/me/connections/" + provider + "/start").session(session).with(user(as)).with(csrf()))
                .andReturn().getResponse();
        assertThat(started.getStatus()).isEqualTo(200);
        Map<String, String> asked = query(URI.create(mapper.readTree(started.getContentAsString()).path("url").asText()));
        Map<String, String> answer;
        if (provider.equals("steam")) {
            answer = FAKE.steamAnswer(asked.get("openid.return_to"));
            answer.put("state", query(URI.create(asked.get("openid.return_to"))).get("state"));
        } else {
            answer = new LinkedHashMap<>(Map.of("code", "good-code", "state", asked.get("state")));
        }
        answer.putAll(changed);
        String outcome = back(as, provider, session, answer);
        // The same address again never works.
        assertThat(back(as, provider, session, answer)).isEqualTo("expired");
        return outcome;
    }

    private String back(UserDetails as, String provider, MockHttpSession session, Map<String, String> answer) throws Exception {
        var request = MockMvcRequestBuilders.get("/api/connections/" + provider + "/return").session(session);
        answer.forEach(request::param);
        if (as != null) {
            request.with(user(as));
        }
        var response = mvc.perform(request).andReturn().getResponse();
        assertThat(response.getStatus()).isEqualTo(303);
        assertThat(response.getHeader("Location")).startsWith("http://localhost:8090/account?view=connections&provider=" + provider);
        return query(URI.create(response.getHeader("Location"))).get("outcome");
    }

    private static Map<String, String> query(URI uri) {
        Map<String, String> fields = new LinkedHashMap<>();
        for (String part : uri.getRawQuery().split("&")) {
            String[] pair = part.split("=", 2);
            fields.put(java.net.URLDecoder.decode(pair[0], java.nio.charset.StandardCharsets.UTF_8), java.net.URLDecoder.decode(pair[1], java.nio.charset.StandardCharsets.UTF_8));
        }
        return fields;
    }

    private JsonNode steam(UserDetails as) throws Exception {
        for (JsonNode one : get(as, "/api/me/connections").is(200).json()) {
            if (one.path("provider").asText().equals("STEAM")) {
                return one;
            }
        }
        throw new AssertionError("no Steam");
    }

    /** Runs what is due; the server's own timer may do some of it. */
    private void runJobs() throws Exception {
        long end = System.currentTimeMillis() + 20_000;
        while (db.sql("SELECT COUNT(*) FROM sync_jobs WHERE state = 'RUNNING' OR (state = 'WAITING' AND run_after <= ?)")
                .param(LocalDateTime.now(ZoneOffset.UTC).plusSeconds(8)).query(Integer.class).single() > 0) {
            assertThat(System.currentTimeMillis()).as("the job never ended").isLessThan(end);
            jobs.work();
            Thread.sleep(50);
        }
    }

    private void makeDue() {
        db.sql("UPDATE sync_jobs SET run_after = ? WHERE state = 'WAITING'").param(LocalDateTime.now(ZoneOffset.UTC).minusSeconds(1)).update();
    }

    private void importAll(UserDetails as) throws Exception {
        post(as, "/api/me/connections/steam/import", "{\"playedAs\": \"ON_HOLD\", \"unplayedAs\": \"PLAN_TO_PLAY\", \"skip\": []}").is(200);
        runJobs();
    }

    private void sync(UserDetails as) throws Exception {
        post(as, "/api/me/connections/steam/sync", null).is(200);
        runJobs();
    }

    private int count(String sql, Object... params) {
        return db.sql(sql).params(params).query(Integer.class).single();
    }

    @Test
    void onlyTheOwnerOfASteamAccountCanConnectIt() throws Exception {
        assertThat(connect(ada, "steam", Map.of("openid.sig", "forged"))).isEqualTo("denied");
        assertThat(connect(ada, "steam", Map.of("state", "guessed"))).isEqualTo("expired");
        assertThat(connect(ada, "steam", Map.of("openid.mode", "cancel"))).isEqualTo("denied");
        // Signed for another site, or by something that isn't Steam.
        assertThat(connect(ada, "steam", Map.of("openid.return_to", "https://elsewhere.example/"))).isEqualTo("denied");
        assertThat(connect(ada, "steam", Map.of("openid.op_endpoint", "https://fake.example/"))).isEqualTo("denied");
        assertThat(connect(ada, "steam", Map.of("openid.claimed_id", "https://fake.example/openid/id/" + FakeProviders.STEAM_ID))).isEqualTo("denied");
        assertThat(back(null, "steam", new MockHttpSession(), Map.of())).isEqualTo("expired");
        assertThat(steam(ada).path("connected").asBoolean()).isFalse();

        assertThat(connect(ada, "steam", Map.of())).isEqualTo("connected");
        assertThat(steam(ada).path("name").asText()).isEqualTo("Ada on Steam");
        assertThat(connect(ben, "steam", Map.of())).isEqualTo("taken");
        assertThat(steam(ben).path("connected").asBoolean()).isFalse();
        FAKE.steamId = "76561190000000002";
        assertThat(connect(ada, "steam", Map.of())).isEqualTo("other");
        assertThat(steam(ada).path("externalId").asText()).isEqualTo(FakeProviders.STEAM_ID);
        get(null, "/api/me/connections").is(401);
        // Nothing came in yet: that needs a yes first.
        post(ada, "/api/me/connections/steam/sync", null).is(409);
        assertThat(get(ada, "/api/library").json()).isEmpty();
    }

    @Test
    void anImportAddsGamesOnceAndKeepsWhatThePlayerWrote() throws Exception {
        track(ada, "elden-ring", "COMPLETED", 40);
        patch(ada, "/api/library/elden-ring", "{\"notes\": \"Beat Malenia\"}").is(200);
        FAKE.steamGames = games(game(1245620, "ELDEN RING", 52 * 60), game(1145360, "Hades", 90), game(504230, "Celeste", 0),
                game(1332010, "Stray", 30), game(211420, "DARK SOULS", 600), game(999999, "Something Else", 5));
        connect(ada, "steam", Map.of());
        JsonNode preview = get(ada, "/api/me/connections/steam/preview").is(200).json();
        assertThat(preview.path("total").asInt()).isEqualTo(6);
        assertThat(preview.path("fresh").findValuesAsText("gameSlug")).containsExactly("hades", "stray", "celeste");
        assertThat(preview.at("/known/0/yours").asInt()).isEqualTo(2400);
        assertThat(preview.path("waiting")).hasSize(1);
        assertThat(preview.path("missing").asInt()).isEqualTo(1);
        assertThat(get(ada, "/api/library").json()).hasSize(1);

        post(ada, "/api/me/connections/steam/import", "{\"playedAs\": \"COMPLETED\"}").is(400);
        post(ada, "/api/me/connections/steam/import", "{\"playedAs\": \"CURRENTLY_PLAYING\", \"unplayedAs\": \"PLAN_TO_PLAY\", \"skip\": [\"stray\"]}").is(200);
        // Pressing it twice makes one job.
        post(ada, "/api/me/connections/steam/sync", null).is(200);
        runJobs();
        assertThat(count("SELECT COUNT(*) FROM sync_jobs WHERE slot = TRUE")).isZero();

        JsonNode elden = entry(ada, "elden-ring");
        assertThat(elden.path("hoursPlayed").asInt()).isEqualTo(40);
        assertThat(elden.path("timeConflict").asBoolean()).isTrue();
        assertThat(elden.path("status").asText()).isEqualTo("COMPLETED");
        assertThat(elden.path("notes").asText()).isEqualTo("Beat Malenia");
        JsonNode hades = entry(ada, "hades");
        assertThat(hades.path("status").asText()).isEqualTo("CURRENTLY_PLAYING");
        assertThat(hades.path("minutesPlayed").asInt()).isEqualTo(90);
        assertThat(hades.path("provider").asText()).isEqualTo("STEAM");
        assertThat(hades.path("providerSyncedAt").asText()).isNotEmpty();
        assertThat(entry(ada, "celeste").path("status").asText()).isEqualTo("PLAN_TO_PLAY");
        assertThat(entry(ada, "stray").isMissingNode()).isTrue();
        assertThat(count("SELECT COUNT(*) FROM game_marks WHERE owned = TRUE AND user_id = ?", id(ada))).isEqualTo(3);
        assertThat(steam(ada).path("lastResult").asText()).isEqualTo("2 games added, 1 updated.");
        // No dates came with it, so no day gets the hours.
        assertThat(count("SELECT COUNT(*) FROM play_sessions")).isZero();

        sync(ada);
        sync(ada);
        assertThat(get(ada, "/api/library").json()).hasSize(3);
        assertThat(entry(ada, "hades").path("minutesPlayed").asInt()).isEqualTo(90);
        assertThat(steam(ada).path("lastResult").asText()).isEqualTo("Nothing new.");
        assertThat(count("SELECT COUNT(*) FROM notifications WHERE user_id = ? AND category = 'SYNC'", id(ada))).isEqualTo(1);
        assertThat(get(ben, "/api/library").json()).isEmpty();
    }

    @Test
    void aCorrectionByHandSurvivesTheNextSync() throws Exception {
        FAKE.steamGames = games(game(1145360, "Hades", 600), game(504230, "Celeste", 120));
        connect(ada, "steam", Map.of());
        importAll(ada);
        patch(ada, "/api/library/hades", "{\"hoursPlayed\": 25, \"notes\": \"Also on Switch\"}").is(200);
        delete(ada, "/api/library/celeste").is(204);
        FAKE.steamGames = games(game(1145360, "Hades", 660), game(504230, "Celeste", 180));
        sync(ada);
        JsonNode hades = entry(ada, "hades");
        assertThat(hades.path("hoursPlayed").asInt()).isEqualTo(25);
        assertThat(hades.path("providerMinutes").asInt()).isEqualTo(660);
        assertThat(hades.path("notes").asText()).isEqualTo("Also on Switch");
        // A game the player took out stays out.
        assertThat(entry(ada, "celeste").isMissingNode()).isTrue();
        patch(ada, "/api/library/hades", "{\"timeSource\": \"PROVIDER\"}").is(200);
        assertThat(entry(ada, "hades").path("hoursPlayed").asInt()).isEqualTo(11);

        // Gone from Steam's list, still in the library.
        FAKE.steamGames = "[]";
        sync(ada);
        assertThat(entry(ada, "hades").path("hoursPlayed").asInt()).isEqualTo(11);
        assertThat(steam(ada).path("lastResult").asText()).contains("no games");
    }

    @Test
    void hiddenEmptyAndBrokenAreThreeThings() throws Exception {
        connect(ada, "steam", Map.of());
        assertThat(get(ada, "/api/me/connections/steam/preview").is(200).json().path("total").asInt()).isZero();
        FAKE.mood = "HIDDEN";
        assertThat(get(ada, "/api/me/connections/steam/preview").is(409).message()).contains("privacy settings");
        assertThat(steam(ada).path("state").asText()).isEqualTo("PRIVATE");
        FAKE.mood = "SLOW";
        assertThat(get(ada, "/api/me/connections/steam/preview").is(502).message()).contains("didn't answer").contains("Nothing was changed");
        FAKE.mood = "OK";

        FAKE.steamGames = games(game(1145360, "Hades", 600));
        importAll(ada);
        assertThat(steam(ada).path("state").asText()).isEqualTo("CONNECTED");
        String success = steam(ada).path("lastSuccessAt").asText();

        // Four tries with growing pauses, then it stops by itself.
        FAKE.mood = "DOWN";
        FAKE.calls.clear();
        sync(ada);
        for (int minutes : new int[] {1, 5, 25}) {
            LocalDateTime next = db.sql("SELECT run_after FROM sync_jobs WHERE state = 'WAITING'").query(LocalDateTime.class).single();
            assertThat(Duration.between(LocalDateTime.now(ZoneOffset.UTC), next)).isBetween(Duration.ofMinutes(minutes).minusSeconds(20), Duration.ofMinutes(minutes));
            assertThat(steam(ada).path("retryAt").asText()).isNotEmpty();
            makeDue();
            runJobs();
        }
        assertThat(count("SELECT COUNT(*) FROM sync_jobs WHERE state = 'WAITING'")).isZero();
        assertThat(FAKE.calls.stream().filter(call -> call.contains("GetOwnedGames"))).hasSize(4);
        assertThat(steam(ada).path("lastError").asText()).contains("Your games stay as they are");
        assertThat(steam(ada).path("lastSuccessAt").asText()).isEqualTo(success);
        assertThat(entry(ada, "hades").path("hoursPlayed").asInt()).isEqualTo(10);

        // Steam says how long to wait.
        FAKE.mood = "BUSY";
        sync(ada);
        LocalDateTime next = db.sql("SELECT run_after FROM sync_jobs WHERE state = 'WAITING'").query(LocalDateTime.class).single();
        assertThat(Duration.between(LocalDateTime.now(ZoneOffset.UTC), next)).isGreaterThan(Duration.ofMinutes(9));
        // A refused key doesn't get better by asking again.
        FAKE.mood = "DENIED";
        sync(ada);
        assertThat(count("SELECT COUNT(*) FROM sync_jobs WHERE slot = TRUE")).isZero();
        assertThat(steam(ada).path("lastError").asText()).contains("refused");
        FAKE.mood = "HIDDEN";
        sync(ada);
        assertThat(steam(ada).path("state").asText()).isEqualTo("PRIVATE");
        assertThat(entry(ada, "hades").path("hoursPlayed").asInt()).isEqualTo(10);
    }

    @Test
    void steamAchievementsAreLabelledAndNeverDoubled() throws Exception {
        FAKE.steamGames = games(game(1145360, "Hades", 600));
        FAKE.achievements.put("1145360", """
                [{"apiname": "A1", "achieved": 1, "unlocktime": 1700000000, "name": "Escaped"}, {"apiname": "A2", "achieved": 0, "unlocktime": 0, "name": "Again"}]""");
        connect(ada, "steam", Map.of());
        importAll(ada);
        JsonNode list = get(ada, "/api/me/achievements/hades").is(200).json();
        assertThat(list.findValuesAsText("source")).containsExactly("STEAM", "STEAM");
        assertThat(list.at("/0/unlockedAt").asText()).startsWith("2023-11-14");
        assertThat(list.at("/1/unlockedAt").isNull()).isTrue();
        // Steam's own can't be changed by hand.
        long steamOne = list.at("/1/id").asLong();
        assertThat(put(ada, "/api/me/achievements/hades/" + steamOne, "{\"unlocked\": true}").status()).isEqualTo(404);

        FAKE.calls.clear();
        sync(ada);
        assertThat(FAKE.calls).noneMatch(call -> call.contains("GetPlayerAchievements"));
        FAKE.steamGames = games(game(1145360, "Hades", 660));
        FAKE.achievements.put("1145360", FAKE.achievements.get("1145360").replace("\"achieved\": 0, \"unlocktime\": 0", "\"achieved\": 1, \"unlocktime\": 1700000500"));
        sync(ada);
        list = get(ada, "/api/me/achievements/hades").json();
        assertThat(list).hasSize(2);
        assertThat(list.at("/1/unlockedAt").isNull()).isFalse();
    }

    @Test
    void disconnectingKeepsTheGamesAndForgetsTheRest() throws Exception {
        FAKE.steamGames = games(game(1145360, "Hades", 600));
        FAKE.achievements.put("1145360", "[{\"apiname\": \"A1\", \"achieved\": 1, \"unlocktime\": 1700000000, \"name\": \"Escaped\"}]");
        connect(ada, "steam", Map.of());
        importAll(ada);
        post(ada, "/api/me/connections/steam/sync", null).is(200);
        delete(ben, "/api/me/connections/steam").is(404);
        delete(ada, "/api/me/connections/steam").is(200);
        runJobs();
        JsonNode hades = entry(ada, "hades");
        assertThat(hades.path("hoursPlayed").asInt()).isEqualTo(10);
        assertThat(hades.path("provider").isNull()).isTrue();
        assertThat(get(ada, "/api/me/achievements/hades").json()).isEmpty();
        for (String table : new String[] {"connections", "connection_games", "sync_jobs"}) {
            assertThat(count("SELECT COUNT(*) FROM " + table)).as(table).isZero();
        }
        // Connected again: the same ten hours, not twenty and no question about it.
        connect(ada, "steam", Map.of());
        importAll(ada);
        assertThat(entry(ada, "hades").path("hoursPlayed").asInt()).isEqualTo(10);
        assertThat(entry(ada, "hades").path("timeConflict").asBoolean()).isFalse();
    }

    @Test
    void staffDecideWhatATitleIs() throws Exception {
        FAKE.steamGames = games(game(211420, "DARK SOULS™ Remastered", 600), game(211421, "Dark Souls", 60));
        connect(ada, "steam", Map.of());
        importAll(ada);
        assertThat(get(ada, "/api/library").json()).isEmpty();
        get(ada, "/api/admin/matches").is(403);
        db.sql("UPDATE users SET role = 'ADMIN' WHERE username = 'ben'").update();
        ben = accounts.loadUserByUsername("ben@example.com");
        JsonNode waiting = get(ben, "/api/admin/matches").is(200).json();
        assertThat(waiting.findValuesAsText("gameSlug")).containsExactly("dark-souls", "dark-souls");
        assertThat(waiting.toString()).doesNotContain("ada");
        post(ben, "/api/admin/matches", "{\"provider\": \"STEAM\", \"externalId\": \"211420\", \"state\": \"MATCHED\", \"gameSlug\": \"nonsense\"}").is(400);
        post(ben, "/api/admin/matches", "{\"provider\": \"STEAM\", \"externalId\": \"211420\", \"state\": \"MATCHED\", \"gameSlug\": \"dark-souls\"}").is(200);
        post(ben, "/api/admin/matches", "{\"provider\": \"STEAM\", \"externalId\": \"211421\", \"state\": \"IGNORED\"}").is(200);
        sync(ada);
        assertThat(entry(ada, "dark-souls").path("hoursPlayed").asInt()).isEqualTo(10);
        assertThat(get(ben, "/api/admin/matches/count").json().path("review").asInt()).isZero();
    }

    @Test
    void discordAndEpicOnlyShowANameAndOnlyIfThePlayerWants() throws Exception {
        assertThat(connect(ada, "discord", Map.of("code", "bad-code"))).isEqualTo("down");
        assertThat(connect(ada, "discord", Map.of())).isEqualTo("connected");
        assertThat(connect(ada, "epic", Map.of())).isEqualTo("connected");
        // The key was handed back, and it is nowhere in the database.
        assertThat(FAKE.calls).anyMatch(call -> call.startsWith("POST /discord/oauth2/token/revoke") && call.contains("secret-token"));
        assertThat(FAKE.calls).anyMatch(call -> call.startsWith("POST /discord/oauth2/token ") && call.contains("code_verifier="));
        assertThat(get(ada, "/api/me/connections").json().toString()).contains("ada_plays").doesNotContain("token").doesNotContain("secret");
        patch(ada, "/api/me/settings", "{\"profileVisibility\": \"PUBLIC\"}").is(200);
        assertThat(get(ben, "/api/players/ada").is(200).json().path("accounts")).isEmpty();
        patch(ada, "/api/me/connections/discord", "{\"showOnProfile\": true}").is(200);
        assertThat(get(null, "/api/players/ada").json().at("/accounts/0/name").asText()).isEqualTo("ada_plays");
        patch(ada, "/api/me/connections/steam", "{\"showOnProfile\": true}").is(404);
        delete(ada, "/api/me/connections/discord").is(200);
        assertThat(get(null, "/api/players/ada").json().path("accounts")).isEmpty();
    }

    @Test
    void dailySyncOnlyForThoseWhoAskedForIt() throws Exception {
        FAKE.steamGames = games(game(1145360, "Hades", 600));
        connect(ada, "steam", Map.of());
        patch(ada, "/api/me/connections/steam", "{\"autoSync\": true}").is(409);
        importAll(ada);
        db.sql("UPDATE sync_jobs SET created_at = ?").param(LocalDateTime.now(ZoneOffset.UTC).minusDays(2)).update();
        jobs.daily();
        assertThat(count("SELECT COUNT(*) FROM sync_jobs WHERE slot = TRUE")).isZero();
        patch(ada, "/api/me/connections/steam", "{\"autoSync\": true}").is(200);
        jobs.daily();
        jobs.daily();
        assertThat(count("SELECT COUNT(*) FROM sync_jobs")).isEqualTo(2);
        runJobs();
        jobs.daily();
        assertThat(count("SELECT COUNT(*) FROM sync_jobs WHERE slot = TRUE")).isZero();
    }

    @Test
    void igdbFillsInAFormButChangesNothing() throws Exception {
        FAKE.igdbGames = """
                [{"id": 7, "name": "Test Game", "url": "https://www.igdb.com/games/test-game", "summary": "A game about tests.", "first_release_date": 1700000000,
                  "cover": {"id": 1, "image_id": "co1abc"}, "screenshots": [{"id": 1, "image_id": "sc1"}], "platforms": [{"id": 6, "name": "PC (Microsoft Windows)"}],
                  "game_modes": [{"id": 1, "name": "Single player"}, {"id": 5, "name": "Massively Multiplayer Online (MMO)"}],
                  "involved_companies": [{"developer": true, "publisher": false, "company": {"id": 3, "name": "Test Studio"}}],
                  "external_games": [{"id": 9, "url": "https://store.steampowered.com/app/4242"}], "expansions": [{"id": 8, "name": "More Tests"}],
                  "videos": [{"id": 2, "name": "Trailer", "video_id": "abc"}]}]""";
        get(ada, "/api/admin/metadata/search?q=test").is(403);
        db.sql("UPDATE users SET role = 'ADMIN' WHERE username = 'ada'").update();
        ada = accounts.loadUserByUsername("ada@example.com");
        assertThat(get(ada, "/api/admin/metadata/search?q=te%22st").is(200).json().at("/0/year").asInt()).isEqualTo(2023);
        assertThat(FAKE.calls).anyMatch(call -> call.contains("search \"te st\";"));
        JsonNode found = get(ada, "/api/admin/metadata/7").is(200).json();
        assertThat(found.path("developer").asText()).isEqualTo("Test Studio");
        assertThat(found.path("publisher").isNull()).isTrue();
        assertThat(found.path("app").asText()).isEqualTo("4242");
        assertThat(found.path("modes").toString()).isEqualTo("[\"solo\"]");
        assertThat(found.at("/addons/0").asText()).isEqualTo("More Tests");
        String url = post(ada, "/api/admin/metadata/picture/sc1?kind=SHOT", null).is(200).json().path("url").asText();
        assertThat(url).startsWith("/media/");
        post(ada, "/api/admin/metadata/picture/sc1?kind=AVATAR", null).is(400);
        FAKE.mood = "DOWN";
        assertThat(get(ada, "/api/admin/metadata/7").is(502).message()).contains("IGDB couldn't be read");
        assertThat(count("SELECT COUNT(*) FROM catalog_games")).isZero();
    }
}
