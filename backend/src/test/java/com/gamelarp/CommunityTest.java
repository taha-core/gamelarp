package com.gamelarp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;

import com.fasterxml.jackson.databind.JsonNode;
import com.gamelarp.media.MediaStore;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.core.userdetails.UserDetails;

/** Who sees what of whom, seen as a guest, a stranger, a friend and somebody who is blocked. */
class CommunityTest extends ApiTestBase {
    static final String REVIEW = """
            {"rating": 5, "vibe": "💀 Brutal", "authorName": "ignored", "body": "The first boss took me a whole evening.",
             "containsSpoilers": false, "asPlayer": true}""";

    @Autowired MediaStore media;

    UserDetails cleo;

    @BeforeEach
    void third() throws Exception {
        cleo = register("cleo");
    }

    void settings(UserDetails who, String profile, String activity, String games) throws Exception {
        patch(who, "/api/me/settings", """
                {"profileVisibility": "%s", "activityVisibility": "%s", "collectionVisibility": "%s"}"""
                .formatted(profile, activity, games)).is(200);
    }

    void befriend(UserDetails a, String aName, UserDetails b, String bName) throws Exception {
        db.sql("INSERT INTO friendships (low_id, high_id, requested_by, accepted_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP(6))")
                .params(Math.min(id(a), id(b)), Math.max(id(a), id(b)), id(a)).update();
    }

    static List<String> names(JsonNode people) {
        return people.findValuesAsText("username");
    }

    @Test
    void everythingIsPrivateUntilThePlayerOpensIt() throws Exception {
        track(ada, "hades", "COMPLETED", 40);
        for (UserDetails viewer : new UserDetails[] {null, ben}) {
            get(viewer, "/api/players/ada").is(404);
            get(viewer, "/api/players/ada/games").is(404);
        }
        assertThat(get(ben, "/api/me/people/search?q=ad").is(200).json()).isEmpty();
        assertThat(get(ada, "/api/players/ada").is(200).at("/relation/self").asBoolean()).isTrue();
        // What a stranger gets is also what the player is shown as a preview.
        get(ada, "/api/players/ada?as=visitor").is(404);
    }

    @Test
    void aProfileShowsOnlyWhatWasChosen() throws Exception {
        track(ada, "hades", "COMPLETED", 40);
        patch(ada, "/api/library/hades", """
                {"notes": "secret thoughts"}""").is(200);
        patch(ada, "/api/me/marks/hades", "{\"favourite\": true}").is(200);
        db.sql("INSERT INTO game_marks (user_id, game_slug, favourite) SELECT ?, 'celeste', TRUE FROM (SELECT 1 AS one) x").param(id(ada)).update();
        settings(ada, "PUBLIC", "PRIVATE", "FRIENDS");
        patch(ada, "/api/me/profile", """
                {"displayName": "Ada L.", "bio": "Plays slowly", "showStats": true}""").is(200);
        befriend(ada, "ada", ben, "ben");

        JsonNode guest = get(null, "/api/players/ADA").is(200).json();
        assertThat(guest.path("displayName").asText()).isEqualTo("Ada L.");
        assertThat(guest.at("/stats/finished").asInt()).isEqualTo(1);
        assertThat(guest.path("favourites").isNull()).isTrue();
        // Without the time they joined, which now and then has a 40 of its own.
        assertThat(guest.toString().replace(guest.path("since").asText(), "")).doesNotContain("example.com", "secret", "40", "hours");
        get(cleo, "/api/players/ada/games").is(404);

        assertThat(get(ben, "/api/players/ada").is(200).at("/favourites").toString()).contains("celeste");
        JsonNode games = get(ben, "/api/players/ada/games").is(200).json();
        assertThat(games.toString()).isEqualTo("[{\"gameSlug\":\"hades\",\"status\":\"COMPLETED\"}]");
    }

    @Test
    void aFriendsOnlyProfileShowsStrangersANameToAsk() throws Exception {
        settings(ada, "FRIENDS", "PRIVATE", "PRIVATE");
        patch(ada, "/api/me/profile", "{\"bio\": \"for friends\"}").is(200);
        JsonNode stranger = get(ben, "/api/players/ada").is(200).json();
        assertThat(stranger.path("limited").asBoolean()).isTrue();
        assertThat(stranger.toString()).doesNotContain("for friends");
        post(ben, "/api/me/people/ada/request", "{\"note\": \"from the co-op night\"}").is(200);
        assertThat(get(ada, "/api/me/people").at("/received/0/note").asText()).isEqualTo("from the co-op night");
        assertThat(get(ada, "/api/me/notifications").at("/items/0/text").asText()).isEqualTo("ben wants to be friends");
        post(ada, "/api/me/people/ben/accept", null).is(200);
        assertThat(get(ben, "/api/players/ada").at("/bio").asText()).isEqualTo("for friends");
        assertThat(get(ben, "/api/players/ada").at("/relation/friend").asText()).isEqualTo("FRIENDS");
    }

    @Test
    void requestsCantBeDoubledOrSentToOneself() throws Exception {
        settings(ada, "PUBLIC", "PRIVATE", "PRIVATE");
        settings(ben, "PUBLIC", "PRIVATE", "PRIVATE");
        post(ada, "/api/me/people/ada/request", null).is(400);
        post(ada, "/api/me/people/cleo/request", null).is(404);
        post(ada, "/api/me/people/ben/request", null).is(200);
        post(ada, "/api/me/people/ben/request", null).is(409);
        post(ada, "/api/me/people/ben/accept", null).is(404);
        // Taken back and sent again: still one notification that day.
        post(ada, "/api/me/people/ben/cancel", null).is(200);
        post(ada, "/api/me/people/ben/request", null).is(200);
        assertThat(get(ben, "/api/me/notifications").at("/unread").asInt()).isEqualTo(1);
        // Both asked: that's a yes.
        post(ben, "/api/me/people/ada/request", null).is(200);
        assertThat(names(get(ada, "/api/me/people").at("/friends"))).containsExactly("ben");
        post(ben, "/api/me/people/ada/unfriend", null).is(200);
        assertThat(get(ada, "/api/me/people").at("/friends")).isEmpty();

        post(ada, "/api/me/people/ben/follow", null).is(200);
        post(ada, "/api/me/people/ben/follow", null).is(200);
        assertThat(names(get(ben, "/api/me/people").at("/followers"))).containsExactly("ada");
        assertThat(get(ben, "/api/me/people").at("/friends")).isEmpty();
    }

    @Test
    void blockingHidesBothFromEachOtherEverywhere() throws Exception {
        settings(ada, "PUBLIC", "PUBLIC", "PUBLIC");
        settings(ben, "PUBLIC", "PUBLIC", "PUBLIC");
        befriend(ada, "ada", ben, "ben");
        post(ada, "/api/games/hades/reviews", REVIEW).is(201);
        long thread = post(ada, "/api/me/threads", """
                {"gameSlug": "hades", "title": "Best first weapon", "body": "Which one did you start with?"}""").is(201).at("/id").asLong();
        assertThat(get(ben, "/api/me/feed").at("/items")).hasSize(1);
        post(ada, "/api/me/people/ben/block", null).is(200);

        assertThat(get(ada, "/api/me/people").at("/friends")).isEmpty();
        assertThat(names(get(ada, "/api/me/people").at("/blocked"))).containsExactly("ben");
        get(ben, "/api/players/ada").is(404);
        get(ada, "/api/players/ben").is(404);
        get(ben, "/api/players/ada/games").is(404);
        get(ben, "/api/threads/" + thread).is(404);
        get(ben, "/api/replies?type=THREAD&id=" + thread).is(404);
        post(ben, "/api/me/replies", """
                {"type": "THREAD", "id": %d, "body": "Hello again"}""".formatted(thread)).is(404);
        post(ben, "/api/me/people/ada/request", null).is(404);
        assertThat(get(ben, "/api/me/feed").at("/items")).isEmpty();
        assertThat(get(ben, "/api/threads").at("/items")).isEmpty();
        assertThat(get(ben, "/api/games/hades/reviews").json()).isEmpty();
        assertThat(get(ben, "/api/me/people/search?q=ada").json()).isEmpty();
        // Everybody else still sees it.
        assertThat(get(null, "/api/games/hades/reviews").json()).hasSize(1);
        assertThat(get(cleo, "/api/threads?game=hades").at("/items")).hasSize(1);
    }

    @Test
    void theFeedKeepsToWhatWasAllowedThenAndIsAllowedNow() throws Exception {
        befriend(ada, "ada", ben, "ben");
        track(ada, "celeste", "CURRENTLY_PLAYING", 1);
        patch(ada, "/api/library/celeste", "{\"status\": \"COMPLETED\"}").is(200);
        settings(ada, "PUBLIC", "FRIENDS", "FRIENDS");
        // Finished while activity was private: never told.
        assertThat(get(ben, "/api/me/feed").at("/items")).isEmpty();

        track(ada, "hades", "CURRENTLY_PLAYING", 3);
        assertThat(get(ben, "/api/me/feed").at("/playing/0/gameSlug").asText()).isEqualTo("hades");
        patch(ada, "/api/library/hades", "{\"status\": \"COMPLETED\"}").is(200);
        patch(ada, "/api/library/hades", "{\"notes\": \"private\"}").is(200);
        JsonNode items = get(ben, "/api/me/feed").at("/items");
        assertThat(items).hasSize(1);
        assertThat(items.at("/0/kind").asText()).isEqualTo("COMPLETED");
        assertThat(get(ben, "/api/me/feed").at("/playing")).isEmpty();

        // Following isn't being friends.
        post(cleo, "/api/me/people/ada/follow", null).is(200);
        assertThat(get(cleo, "/api/me/feed").at("/items")).isEmpty();
        settings(ada, "PUBLIC", "PUBLIC", "FRIENDS");
        assertThat(get(cleo, "/api/me/feed").at("/items")).as("told to friends only at the time").isEmpty();

        // Not finished after all, then finished again: gone, then back once.
        patch(ada, "/api/library/hades", "{\"status\": \"ON_HOLD\"}").is(200);
        assertThat(get(ben, "/api/me/feed").at("/items")).isEmpty();
        patch(ada, "/api/library/hades", "{\"status\": \"COMPLETED\"}").is(200);
        assertThat(get(ben, "/api/me/feed").at("/items")).hasSize(1);
        settings(ada, "PUBLIC", "PRIVATE", "PRIVATE");
        assertThat(get(ben, "/api/me/feed").at("/items")).isEmpty();
    }

    @Test
    void aCollectionThatTurnsPrivateDisappearsEverywhere() throws Exception {
        settings(ada, "PUBLIC", "PUBLIC", "PRIVATE");
        long id = post(ada, "/api/me/collections", """
                {"name": "Rainy days", "visibility": "PUBLIC"}""").is(200).at("/collections/0/id").asLong();
        patch(ada, "/api/me/profile", "{\"collections\": [" + id + "]}").is(200);
        post(ben, "/api/me/people/ada/follow", null).is(200);
        assertThat(get(null, "/api/players/ada").at("/collections/0/name").asText()).isEqualTo("Rainy days");
        assertThat(get(ben, "/api/me/feed").at("/items/0/collection").asText()).isEqualTo("Rainy days");
        patch(ada, "/api/me/collections/" + id, "{\"visibility\": \"PRIVATE\"}").is(200);
        assertThat(get(null, "/api/players/ada").at("/collections")).isEmpty();
        assertThat(get(ben, "/api/me/feed").at("/items")).isEmpty();
        // Somebody else's collection can't be put on a profile.
        patch(ben, "/api/me/profile", "{\"collections\": [" + id + "]}").is(404);
    }

    @Test
    void guestReviewsStayAsTheyAreAndPlayersOwnTheirs() throws Exception {
        String guest = REVIEW.replace("ignored", "ada").replace("true}", "false}");
        assertThat(post(null, "/api/games/hades/reviews", guest).is(201).at("/authorName").asText()).isEqualTo("ada");
        // The same name isn't the same person.
        JsonNode first = get(ada, "/api/games/hades/reviews").at("/0");
        assertThat(first.at("/community/player").isNull()).isTrue();
        assertThat(first.at("/community/mine").asBoolean()).isFalse();
        delete(ada, "/api/me/reviews/" + first.path("id").asLong()).is(404);

        JsonNode mine = post(ada, "/api/games/hades/reviews", REVIEW).is(201).json();
        assertThat(mine.path("authorName").asText()).isEqualTo("ada");
        assertThat(mine.at("/community/mine").asBoolean()).isTrue();
        long id = mine.path("id").asLong();
        post(ada, "/api/games/hades/reviews", REVIEW).is(409);
        put(ben, "/api/me/reviews/" + id, REVIEW).is(404);
        assertThat(put(ada, "/api/me/reviews/" + id, REVIEW.replace("\"rating\": 5", "\"rating\": 3")).is(200)
                .at("/rating").asInt()).isEqualTo(3);

        put(ada, "/api/me/reactions", "{\"type\": \"REVIEW\", \"id\": " + id + ", \"liked\": true}").is(400);
        put(ben, "/api/me/reactions", "{\"type\": \"REVIEW\", \"id\": " + id + ", \"liked\": true}").is(200);
        JsonNode counts = put(ben, "/api/me/reactions", "{\"type\": \"REVIEW\", \"id\": " + id + ", \"liked\": false}").is(200).json();
        assertThat(counts.toString()).isEqualTo("{\"likes\":0,\"dislikes\":1,\"liked\":false}");

        delete(ada, "/api/me/reviews/" + id).is(204);
        assertThat(get(null, "/api/games/hades/reviews").json()).hasSize(1);
        get(null, "/api/replies?type=REVIEW&id=" + id).is(404);
        post(ada, "/api/games/hades/reviews", REVIEW).is(201);
    }

    @Test
    void discussionsTakeRepliesAndKeepSpoilersOutOfLists() throws Exception {
        String start = """
                {"gameSlug": "hades", "title": "About the ending", "body": "He finds her in the garden", "spoilers": true}""";
        post(null, "/api/me/threads", start).is(401);
        long id = post(ada, "/api/me/threads", start).is(201).at("/id").asLong();
        post(ada, "/api/me/threads", start).is(409);
        JsonNode listed = get(null, "/api/threads?game=hades").at("/items/0");
        assertThat(listed.path("spoilers").asBoolean()).isTrue();
        assertThat(listed.toString()).doesNotContain("garden");
        String reply = "{\"type\": \"THREAD\", \"id\": " + id + ", \"body\": \"I cried\"}";
        long replyId = post(ben, "/api/me/replies", reply).is(201).at("/id").asLong();
        post(ben, "/api/me/replies", reply).is(409);
        JsonNode note = get(ada, "/api/me/notifications").at("/items/0");
        assertThat(note.path("text").asText()).isEqualTo("ben answered your discussion about Hades");
        assertThat(note.path("link").asText()).isEqualTo("/community/" + id);
        put(ada, "/api/me/replies/" + replyId, reply).is(404);
        delete(ben, "/api/me/replies/" + replyId).is(204);
        assertThat(get(null, "/api/replies?type=THREAD&id=" + id).at("/items")).isEmpty();
        assertThat(get(null, "/api/threads/" + id).at("/replies").asInt()).isZero();
        delete(ben, "/api/me/threads/" + id).is(404);
        delete(ada, "/api/me/threads/" + id).is(204);
        get(null, "/api/threads/" + id).is(404);
        for (int n = 0; n < 4; n++) {
            post(ada, "/api/me/threads", start.replace("garden", "garden " + n)).is(n < 3 ? 201 : 429);
        }
    }

    @Test
    void thePartnerFinderShowsOpenListingsToPlayersOnly() throws Exception {
        String form = """
                {"gameSlug": "hades", "platform": "pc", "crossplay": true, "language": "Urdu", "timezone": "Asia/Karachi",
                 "availability": "Weekday evenings", "playStyle": "CASUAL", "note": "Relaxed", "days": 7}""";
        get(null, "/api/me/finder").is(401);
        long id = post(ada, "/api/me/finder", form).is(201).at("/id").asLong();
        post(ada, "/api/me/finder", form.replace("Asia/Karachi", "Moon/Base")).is(400);
        assertThat(get(ben, "/api/me/finder?platform=xbox&language=urdu").at("/items")).as("crossplay").hasSize(1);
        assertThat(get(ben, "/api/me/finder?style=COMPETITIVE").at("/items")).isEmpty();
        assertThat(get(ben, "/api/me/finder").json().toString()).doesNotContain("example.com");
        // Looking for people means they may ask, even with a private profile.
        post(ben, "/api/me/people/ada/request", "{\"note\": \"I'm in\"}").is(200);
        put(ben, "/api/me/finder/" + id, form).is(404);
        post(ada, "/api/me/finder/" + id + "/close", null).is(200);
        assertThat(get(ben, "/api/me/finder").at("/items")).isEmpty();
        post(cleo, "/api/me/people/ada/request", null).is(404);
        db.sql("UPDATE listings SET state = 'OPEN', expires_at = '2020-01-01 00:00:00'").update();
        assertThat(get(ben, "/api/me/finder").at("/items")).isEmpty();
        assertThat(get(ada, "/api/me/finder?mine=true").at("/items/0/open").asBoolean()).isFalse();
    }

    @Test
    void reportsAreKeptOncePerPlayer() throws Exception {
        settings(ada, "PUBLIC", "PRIVATE", "PRIVATE");
        String report = "{\"type\": \"PLAYER\", \"target\": \"ada\", \"reason\": \"SPAM\"}";
        post(null, "/api/me/reports", report).is(401);
        post(ben, "/api/me/reports", report).is(200);
        post(ben, "/api/me/reports", report).is(200);
        post(ben, "/api/me/reports", report.replace("\"PLAYER\"", "\"REPLY\"")).is(404);
        assertThat(db.sql("SELECT COUNT(*) FROM reports").query(Integer.class).single()).isEqualTo(1);
    }

    @Test
    void uploadsAreRedrawnAndCheckedAndGoWithTheAccount() throws Exception {
        ByteArrayOutputStream png = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(600, 300, BufferedImage.TYPE_INT_ARGB), "png", png);
        assertThat(upload("avatar", "<script>alert(1)</script>".getBytes())).isEqualTo(400);
        assertThat(upload("avatar", png.toByteArray())).isEqualTo(200);
        String name = get(ada, "/api/me/profile").at("/avatar").asText();
        assertThat(name).endsWith(".jpg");
        var served = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/media/" + name))
                .andReturn().getResponse();
        BufferedImage stored = ImageIO.read(new java.io.ByteArrayInputStream(served.getContentAsByteArray()));
        assertThat(stored.getWidth()).isEqualTo(256);
        assertThat(stored.getHeight()).isEqualTo(256);
        assertThat(served.getHeader("Cache-Control")).contains("max-age=2592000", "immutable");
        assertThat(get(null, "/media/" + MediaStore.thumb(name)).status()).isEqualTo(200);
        for (String outside : new String[] {"/media/..%2f..%2fapplication.properties", "/media/none.jpg"}) {
            assertThat(get(null, outside).status()).isIn(400, 404);
        }
        delete(ada, "/api/me/profile/avatar").is(200);
        assertThat(get(null, "/media/" + name).status()).isEqualTo(404);
    }

    /** Uploads were files in DATA_DIR/media once. */
    @Test
    void picturesFromBeforeMoveIntoTheDatabase() throws Exception {
        Path folder = Files.createDirectories(Path.of("target/test-data/media"));
        // The other one is no small picture: names are random, and some end like that.
        for (String name : new String[] {"old", "other-s"}) {
            Files.write(folder.resolve(name + ".jpg"), new byte[] {1, 2, 3});
            Files.write(folder.resolve(name + "-s.jpg"), new byte[] {4});
        }
        for (String name : new String[] {"old", "other-s", "lost"}) {
            db.sql("INSERT INTO media (name, kind, width, height, bytes) VALUES (?, 'AVATAR', 256, 256, 3)").param(name + ".jpg").update();
        }
        media.fetchOldFiles();
        for (String name : new String[] {"old", "other-s"}) {
            assertThat(media.content(name + ".jpg")).hasValue(new byte[] {1, 2, 3});
            assertThat(media.content(name + "-s.jpg")).hasValue(new byte[] {4});
        }
        assertThat(get(null, "/media/lost.jpg").status()).isEqualTo(404);
    }

    int upload(String what, byte[] content) throws Exception {
        return mvc.perform(multipart("/api/me/profile/" + what).file(new MockMultipartFile("file", "x.png", "image/png", content))
                .with(csrf()).with(user(ada))).andReturn().getResponse().getStatus();
    }
}
