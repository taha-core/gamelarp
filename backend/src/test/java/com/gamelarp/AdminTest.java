package com.gamelarp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.gamelarp.admin.CatalogAdmin;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.core.userdetails.UserDetails;

/** The admin area: who may do what, and that the catalog changes for everybody without losing anything. */
class AdminTest extends ApiTestBase {
    @Autowired CatalogAdmin catalog;
    @Autowired com.gamelarp.catalog.GameCatalog games;

    UserDetails boss;
    UserDetails mod;

    @BeforeEach
    void staff() throws Exception {
        catalog.reload();
        register("boss");
        register("mod");
        db.sql("UPDATE users SET role = 'ADMIN' WHERE username = 'boss'").update();
        db.sql("UPDATE users SET role = 'MODERATOR' WHERE username = 'mod'").update();
        boss = accounts.loadUserByUsername("boss@example.com");
        mod = accounts.loadUserByUsername("mod@example.com");
    }

    @AfterEach
    void bundledAgain() {
        db.sql("DELETE FROM catalog_games").update();
        db.sql("DELETE FROM slug_aliases").update();
        db.sql("DELETE FROM site_content").update();
        catalog.reload();
    }

    private String upload() throws Exception {
        var png = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(800, 600, BufferedImage.TYPE_INT_RGB), "png", png);
        String body = mvc.perform(multipart("/api/admin/media").file(new MockMultipartFile("file", "x.png", "image/png", png.toByteArray()))
                .with(csrf()).with(user(boss))).andReturn().getResponse().getContentAsString();
        return mapper.readTree(body).path("url").asText();
    }

    private ObjectNode game(String title) throws Exception {
        return (ObjectNode) mapper.readTree("""
                {"title": "%s", "year": 2026, "genres": ["indie"], "tagline": "A tiny test of patience",
                 "description": "Made by an administrator to see whether everything works.", "timeSink": "~9h", "pain": 4,
                 "players": "1", "developer": "Test Studio", "publisher": null, "platforms": "PC, PS5", "officialUrl": null,
                 "screenshots": [], "reqMin": ["Memory: 8 GB RAM"], "reqRec": null, "related": ["hades"], "coverUrl": null, "heroUrl": null}"""
                .formatted(title));
    }

    private String change(int revision, JsonNode game) {
        return mapper.createObjectNode().put("revision", revision).set("game", game).toString();
    }

    private String fresh(String slug, JsonNode game) {
        return mapper.createObjectNode().put("slug", slug).set("game", game).toString();
    }

    /** Makes and publishes a complete game. */
    private void publish(String slug, String title) throws Exception {
        ObjectNode game = game(title);
        game.put("coverUrl", upload()).put("heroUrl", upload()).putArray("screenshots").add(upload());
        int revision = post(boss, "/api/admin/games", fresh(slug, game)).is(201).at("/revision").asInt();
        post(boss, "/api/admin/games/" + slug + "/publish", change(revision, null)).is(200);
    }

    @Test
    void onlyStaffGetsInAndModeratorsOnlyModerate() throws Exception {
        String[][] admin = {{"GET", "/api/admin/games"}, {"POST", "/api/admin/games"}, {"PUT", "/api/admin/games/hades"},
                {"POST", "/api/admin/games/hades/publish"}, {"POST", "/api/admin/games/hades/archive"}, {"POST", "/api/admin/games/hades/restore"},
                {"POST", "/api/admin/games/hades/rename"}, {"DELETE", "/api/admin/games/hades?confirm=hades"}, {"GET", "/api/admin/catalog-export"},
                {"PUT", "/api/admin/home"}, {"POST", "/api/admin/announcements"}, {"GET", "/api/admin/players"},
                {"POST", "/api/admin/players/1/suspend"}, {"POST", "/api/admin/players/1/role"}, {"GET", "/api/admin/messages"},
                {"POST", "/api/admin/messages/1"}, {"GET", "/api/admin/stats"}, {"GET", "/api/admin/log"}};
        for (String[] call : admin) {
            String body = call[0].equals("GET") || call[0].equals("DELETE") ? null : "{}";
            call(null, call[0], call[1], body).is(401);
            call(ada, call[0], call[1], body).is(403);
            call(mod, call[0], call[1], body).is(403);
        }
        for (String path : new String[] {"/api/staff/reports", "/api/staff/reports/count"}) {
            get(null, path).is(401);
            get(ada, path).is(403);
            get(mod, path).is(200);
            get(boss, path).is(200);
        }
        post(ada, "/api/staff/reports/settle", "{\"type\": \"REVIEW\", \"id\": 1, \"decision\": \"HIDE\", \"reason\": \"because\"}").is(403);
        // Asking for it while registering doesn't help either.
        post(null, "/api/auth/register", """
                {"username": "sneaky", "email": "sneaky@example.com", "password": "%s", "confirmPassword": "%s", "role": "ADMIN"}"""
                .formatted(PASSWORD, PASSWORD));
        assertThat(db.sql("SELECT COUNT(*) FROM users WHERE role = 'ADMIN'").query(Integer.class).single()).isOne();
    }

    @Test
    void aNewGameIsInvisibleUntilItIsPublishedAndKeepsItsHistoryWhenArchived() throws Exception {
        String gap = post(boss, "/api/admin/games", fresh("test-of-patience", game("Test of Patience"))).is(201).at("/state").asText();
        assertThat(gap).isEqualTo("DRAFT");
        assertThat(get(null, "/api/catalog").is(200).at("/games")).isEmpty();
        post(ada, "/api/library", "{\"gameSlug\": \"test-of-patience\", \"status\": \"PLAN_TO_PLAY\", \"hoursPlayed\": 0}").is(404);
        // No cover yet.
        post(boss, "/api/admin/games/test-of-patience/publish", change(1, null)).is(400);

        ObjectNode game = game("Test of Patience");
        game.put("coverUrl", upload()).put("heroUrl", upload());
        put(boss, "/api/admin/games/test-of-patience", change(1, game)).is(200);
        // Somebody with an older copy open can't write over it.
        put(boss, "/api/admin/games/test-of-patience", change(1, game("Older copy"))).is(409);
        post(boss, "/api/admin/games/test-of-patience/publish", change(2, null)).is(200);

        assertThat(get(null, "/api/catalog").at("/games/0/painBucket").asText()).isEqualTo("hard");
        track(ada, "test-of-patience", "CURRENTLY_PLAYING", 3);
        post(null, "/api/games/test-of-patience/reviews",
                "{\"rating\": 3, \"vibe\": \"💀 Brutal\", \"authorName\": \"guest\", \"body\": \"It tested my patience.\", \"containsSpoilers\": false}").is(201);

        // A restart reads the same rows.
        catalog.reload();
        assertThat(games.isPublished("test-of-patience")).isTrue();
        assertThat(get(boss, "/api/admin/games/test-of-patience").at("/uses/libraries").asInt()).isOne();

        delete(boss, "/api/admin/games/test-of-patience?confirm=test-of-patience").is(409);
        post(boss, "/api/admin/games/test-of-patience/archive", "{\"reason\": \"Only a test\"}").is(200);
        delete(boss, "/api/admin/games/test-of-patience?confirm=test-of-patience").is(409);
        assertThat(get(null, "/api/catalog").at("/archived/0").asText()).isEqualTo("test-of-patience");
        assertThat(entry(ada, "test-of-patience").path("hoursPlayed").asInt()).isEqualTo(3);
        assertThat(get(null, "/api/games/test-of-patience/reviews").json()).hasSize(1);
        patch(ada, "/api/library/test-of-patience", "{\"hoursPlayed\": 4}").is(200);
        post(ben, "/api/library", "{\"gameSlug\": \"test-of-patience\", \"status\": \"PLAN_TO_PLAY\", \"hoursPlayed\": 0}").is(404);
        post(boss, "/api/admin/games/test-of-patience/restore", "{}").is(200);
        assertThat(games.isPublished("test-of-patience")).isTrue();
        assertThat(get(boss, "/api/admin/log").json().findValuesAsText("action"))
                .containsExactly("GAME_RESTORED", "GAME_ARCHIVED", "GAME_PUBLISHED", "GAME_CREATED");
    }

    @Test
    void aBundledGameCanBeChangedAndArchivedButNotDeleted() throws Exception {
        ObjectNode hades = get(boss, "/api/admin/games/hades").is(200).at("/game").deepCopy();
        hades.put("tagline", "Leave, die, repeat");
        put(boss, "/api/admin/games/hades", change(0, hades)).is(200);
        assertThat(get(null, "/api/catalog").at("/games")).isEmpty();
        assertThat(get(boss, "/api/admin/games/hades").at("/draft/tagline").asText()).isEqualTo("Leave, die, repeat");
        post(boss, "/api/admin/games/hades/publish", change(1, null)).is(200);
        JsonNode now = get(null, "/api/catalog").at("/games/0");
        // Everything that wasn't touched is as it was.
        ObjectNode expected = games.bundledGames().get("hades").deepCopy();
        assertThat(now).isEqualTo(expected.put("tagline", "Leave, die, repeat"));
        post(boss, "/api/admin/games/hades/archive", "{\"reason\": \"Only a test\"}").is(200);
        delete(boss, "/api/admin/games/hades?confirm=hades").is(409);
        post(boss, "/api/admin/games/hades/restore", "{}").is(200);
        post(boss, "/api/admin/games", fresh("hades", game("Second Hades"))).is(409);
        put(boss, "/api/admin/games/hades", change(9, hades)).is(409);
    }

    @Test
    void everyBundledGamePassesTheFormUnchanged() throws Exception {
        // Opening and publishing a game without a change must not alter it.
        for (String slug : List.of("elden-ring", "silksong", "stray", "zelda", "civilization-vi")) {
            JsonNode before = games.bundledGames().get(slug);
            int revision = put(boss, "/api/admin/games/" + slug, change(0, before)).is(200).at("/revision").asInt();
            JsonNode after = post(boss, "/api/admin/games/" + slug + "/publish", change(revision, null)).is(200).at("/game");
            assertThat(after).isEqualTo(before);
        }
    }

    @Test
    void theFormRefusesWhatWouldBreakAPage() throws Exception {
        for (String broken : new String[] {"{\"title\": \"\"}", "{\"pain\": 6}", "{\"year\": 1492}", "{\"genres\": [\"sports\"]}",
                "{\"timeSink\": \"ages\"}", "{\"related\": [\"no-such-game\"]}", "{\"coverUrl\": \"https://elsewhere.example/x.jpg\"}",
                "{\"heroUrl\": \"https://shared.akamai.steamstatic.com.elsewhere.example/store_item_assets/steam/apps/570/library_hero.jpg\"}",
                "{\"coverUrl\": \"/images/../application.properties\"}", "{\"coverUrl\": \"/media/unknown.jpg\"}",
                "{\"officialUrl\": \"javascript:alert(1)\"}", "{\"trailer\": {\"name\": \"x\", \"hls\": \"https://elsewhere.example/x.m3u8\"}}",
                "{\"description\": \"" + "x".repeat(3001) + "\"}"}) {
            ObjectNode game = game("Broken");
            game.setAll((ObjectNode) mapper.readTree(broken));
            post(boss, "/api/admin/games", fresh("broken", game)).is(400);
        }
        for (String slug : new String[] {"Not A Slug", "../x", "", "a--b"}) {
            post(boss, "/api/admin/games", fresh(slug, game("Fine"))).is(400);
        }
        // Games with their large pictures on Steam's servers can be edited like the others.
        ObjectNode dota = get(boss, "/api/admin/games/dota-2").is(200).at("/game").deepCopy();
        assertThat(dota.path("heroUrl").asText()).startsWith("https://shared.akamai.steamstatic.com/");
        put(boss, "/api/admin/games/dota-2", change(0, dota.put("tagline", "Another tagline"))).is(200);
    }

    @Test
    void renamingTakesEverythingPlayersHaveAlong() throws Exception {
        assertThat(new TreeSet<>(CatalogAdmin.TABLES)).isEqualTo(new TreeSet<>(db.sql(
                "SELECT LOWER(table_name) FROM information_schema.columns WHERE LOWER(column_name) = 'game_slug'").query(String.class).set()));
        track(ada, "hades", "COMPLETED", 40);
        post(ada, "/api/me/collections", "{\"name\": \"Greek\", \"games\": [\"hades\"]}").is(200);
        post(boss, "/api/admin/games/hades/rename", "{\"slug\": \"stray\"}").is(409);
        post(boss, "/api/admin/games/hades/rename", "{\"slug\": \"hades-one\"}").is(200);
        assertThat(entry(ada, "hades-one").path("hoursPlayed").asInt()).isEqualTo(40);
        JsonNode site = get(null, "/api/catalog").json();
        assertThat(site.at("/moved/hades").asText()).isEqualTo("hades-one");
        assertThat(site.at("/games/0/slug").asText()).isEqualTo("hades-one");
        get(boss, "/api/admin/games/hades").is(404);
        // A game that had it as a similar one can still be edited.
        String friend = games.bundledGames().values().stream().filter(g -> g.path("related").toString().contains("\"hades\""))
                .findFirst().orElseThrow().path("slug").asText();
        put(boss, "/api/admin/games/" + friend, change(0, games.bundledGames().get(friend))).is(200);
        // And again: the first address follows.
        post(boss, "/api/admin/games/hades-one/rename", "{\"slug\": \"hades-1\"}").is(200);
        assertThat(get(null, "/api/catalog").at("/moved/hades").asText()).isEqualTo("hades-1");
        post(boss, "/api/admin/games", fresh("hades", game("Another one"))).is(409);
    }

    @Test
    void aChangeFromAnotherCopyOfTheServerIsNoticed() throws Exception {
        assertThat(get(null, "/api/catalog").at("/archived")).isEmpty();
        db.sql("INSERT INTO catalog_games (slug, state) VALUES ('hades', 'ARCHIVED')").update();
        assertThat(get(null, "/api/catalog").at("/archived").toString()).isEqualTo("[\"hades\"]");
        assertThat(games.isPublished("hades")).isFalse();
        db.sql("DELETE FROM catalog_games").update();
        assertThat(get(null, "/api/catalog").at("/archived")).isEmpty();
    }

    @Test
    void theExportHoldsWhatIsPublishedAndNothingElse() throws Exception {
        publish("test-of-patience", "Test of Patience");
        post(boss, "/api/admin/games", fresh("secret-draft", game("Secret Draft"))).is(201);
        post(boss, "/api/admin/games/stray/archive", "{\"reason\": \"Only a test\"}").is(200);
        track(ada, "hades", "COMPLETED", 40);
        patch(ada, "/api/library/hades", "{\"notes\": \"my private note\"}").is(200);
        put(boss, "/api/admin/home", "{\"featured\": [\"test-of-patience\", \"hades\"], \"hidden\": [\"spill\"]}").is(200);

        byte[] zip = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/admin/catalog-export")
                .with(user(boss))).andReturn().getResponse().getContentAsByteArray();
        Map<String, byte[]> files = new LinkedHashMap<>();
        try (var in = new ZipInputStream(new ByteArrayInputStream(zip))) {
            for (ZipEntry e = in.getNextEntry(); e != null; e = in.getNextEntry()) {
                files.put(e.getName(), in.readAllBytes());
            }
        }
        String text = new String(files.get("src/data/catalog.json"), StandardCharsets.UTF_8);
        JsonNode out = mapper.readTree(text);
        String pictures = "backend/src/main/resources/public/images/test-of-patience/";
        assertThat(files).containsKeys(pictures + "cover.jpg", pictures + "hero.jpg", pictures + "screenshot-01.jpg").hasSize(5);
        assertThat(out.path("games")).hasSize(games.bundledGames().size());
        assertThat(out.path("featured").toString()).isEqualTo("[\"test-of-patience\",\"hades\"]");
        List<String> slugs = out.path("games").findValuesAsText("slug");
        assertThat(slugs).contains("test-of-patience").doesNotContain("secret-draft", "stray");
        assertThat(text).doesNotContain("Secret Draft", "/media/", "private note", "@example.com", "\"stray\"");
    }

    @Test
    void theHomePageAndTheNoticeFollowTheirSettings() throws Exception {
        put(boss, "/api/admin/home", "{\"featured\": [\"no-such-game\"]}").is(400);
        put(boss, "/api/admin/home", "{\"featured\": []}").is(400);
        put(boss, "/api/admin/home", "{\"hidden\": [\"everything\"]}").is(400);
        put(boss, "/api/admin/home", "{\"hidden\": [\"cast\"]}").is(200);
        put(boss, "/api/admin/home", "{\"trending\": [\"hades\", \"stray\"]}").is(200);
        assertThat(get(null, "/api/catalog").at("/home/trending/0").asText()).isEqualTo("hades");
        assertThat(get(null, "/api/catalog").at("/announcement").isNull()).isTrue();
        String now = java.time.Instant.now().toString();
        String later = java.time.Instant.now().plusSeconds(3600).toString();
        String notice = "{\"text\": \"%s\", \"link\": \"%s\", \"startsAt\": \"%s\", \"endsAt\": \"%s\"}";
        post(boss, "/api/admin/announcements", notice.formatted("Tomorrow", "/library", later, later)).is(400);
        post(boss, "/api/admin/announcements", notice.formatted("Bad", "//elsewhere.example", now, later)).is(400);
        post(boss, "/api/admin/announcements", notice.formatted("Not yet", "/library", later, java.time.Instant.now().plusSeconds(7200))).is(200);
        assertThat(get(null, "/api/catalog").at("/announcement").isNull()).isTrue();
        JsonNode all = post(boss, "/api/admin/announcements", notice.formatted("New games", "/library", now, later)).is(200).json();
        assertThat(get(null, "/api/catalog").at("/announcement/text").asText()).isEqualTo("New games");
        for (JsonNode one : all) {
            delete(boss, "/api/admin/announcements/" + one.path("id").asLong()).is(200);
        }
    }

    @Test
    void aModeratorSettlesReportsAndTheAuthorHearsWhy() throws Exception {
        String review = "{\"rating\": 1, \"vibe\": \"🥱 Mid\", \"authorName\": \"x\", \"body\": \"Buy cheap keys on my page now.\", \"containsSpoilers\": false, \"asPlayer\": true}";
        long id = post(ada, "/api/games/hades/reviews", review).is(201).at("/id").asLong();
        post(ben, "/api/me/reports", "{\"type\": \"REVIEW\", \"target\": \"" + id + "\", \"reason\": \"SPAM\", \"details\": \"An ad\"}").is(200);
        JsonNode open = get(mod, "/api/staff/reports").is(200).json();
        assertThat(open).hasSize(1);
        assertThat(open.at("/0/author").asText()).isEqualTo("ada");
        String verdict = "{\"type\": \"REVIEW\", \"id\": " + id + ", \"decision\": \"%s\", \"reason\": \"%s\"}";
        post(mod, "/api/staff/reports/settle", verdict.formatted("HIDE", "")).is(400);
        assertThat(post(mod, "/api/staff/reports/settle", verdict.formatted("HIDE", "Advertising")).is(200).at("/hidden").asBoolean()).isTrue();
        assertThat(get(null, "/api/games/hades/reviews").json()).isEmpty();
        assertThat(get(mod, "/api/staff/reports").json()).isEmpty();
        assertThat(get(mod, "/api/staff/reports?done=true").at("/0/resolution").asText()).isEqualTo("Advertising");
        assertThat(get(ada, "/api/me/notifications").json().toString()).contains("Advertising");
        assertThat(post(mod, "/api/staff/reports/settle", verdict.formatted("SHOW", "")).is(200).at("/hidden").asBoolean()).isFalse();
        assertThat(get(null, "/api/games/hades/reviews").json()).hasSize(1);
        // The log says what happened, not what the post said.
        assertThat(get(boss, "/api/admin/log").json().toString()).contains("HIDDEN", "SHOWN_AGAIN").doesNotContain("cheap keys");
    }

    @Test
    void accountsCanBeSuspendedAndTheLastAdminIsSafe() throws Exception {
        assertThat(get(boss, "/api/admin/players?q=AD").is(200).at("/items/0/username").asText()).isEqualTo("ada");
        String suspend = "/api/admin/players/" + id(ada);
        post(boss, suspend + "/suspend", "{\"reason\": \"\"}").is(400);
        post(boss, suspend + "/suspend", "{\"reason\": \"Spam\"}").is(200);
        get(ada, "/api/library").is(401);
        assertThat(get(boss, "/api/admin/players?show=suspended").at("/items")).hasSize(1);
        post(boss, suspend + "/restore", "{}").is(200);
        get(ada, "/api/library").is(200);

        String role = "{\"role\": \"%s\", \"password\": \"%s\"}";
        post(boss, "/api/admin/players/" + id(ben) + "/role", role.formatted("ADMIN", "wrong")).is(403);
        post(boss, "/api/admin/players/" + id(boss) + "/role", role.formatted("PLAYER", PASSWORD)).is(409);
        post(boss, "/api/admin/players/" + id(boss) + "/suspend", "{\"reason\": \"Oops\"}").is(409);
        assertThat(post(boss, "/api/admin/players/" + id(ben) + "/role", role.formatted("ADMIN", PASSWORD)).is(200).at("/role").asText()).isEqualTo("ADMIN");
        post(boss, "/api/admin/players/" + id(boss) + "/role", role.formatted("PLAYER", PASSWORD)).is(200);
        // The new role counts at once, for both.
        get(boss, "/api/admin/players").is(403);
        get(ben, "/api/admin/players").is(200);
    }

    @Test
    void messagesStayInTheInboxAndMoveThroughItsStates() throws Exception {
        post(null, "/api/contact", "{\"name\": \"Zed\", \"email\": \"zed@example.com\", \"message\": \"The search is great, thanks a lot.\"}").is(201);
        JsonNode inbox = get(boss, "/api/admin/messages").is(200).json();
        assertThat(inbox.at("/0/state").asText()).isEqualTo("NEW");
        long id = inbox.at("/0/id").asLong();
        assertThat(get(boss, "/api/admin/messages/count").at("/new").asInt()).isOne();
        for (String state : new String[] {"READ", "RESOLVED", "ARCHIVED"}) {
            assertThat(post(boss, "/api/admin/messages/" + id, "{\"state\": \"" + state + "\"}").is(200).at("/state").asText()).isEqualTo(state);
        }
        post(boss, "/api/admin/messages/" + id, "{\"state\": \"SHREDDED\"}").is(400);
        assertThat(get(boss, "/api/admin/messages").json()).isEmpty();
        assertThat(get(boss, "/api/admin/messages?state=ARCHIVED").json()).hasSize(1);
        assertThat(get(null, "/api/catalog").json().toString()).doesNotContain("zed@");
    }

    @Test
    void theNumbersCountWhatIsThereAndSaySinceWhen() throws Exception {
        track(ada, "hades", "COMPLETED", 40);
        track(ben, "hades", "PLAN_TO_PLAY", 0);
        track(ben, "stray", "PLAN_TO_PLAY", 0);
        JsonNode stats = get(boss, "/api/admin/stats?days=30").is(200).json();
        assertThat(stats.at("/series/saves/total").asInt()).isEqualTo(3);
        assertThat(stats.at("/series/saves/days")).hasSize(30);
        assertThat(stats.at("/series/saves/days/29").asInt()).isEqualTo(3);
        assertThat(stats.at("/popular/0/gameSlug").asText()).isEqualTo("hades");
        assertThat(stats.at("/series/reports/since").isNull()).isTrue();
        assertThat(stats.at("/series/active/since").isNull()).isFalse();
        assertThat(stats.toString()).doesNotContain("ada", "example.com");
    }
}
