package com.gamelarp.admin;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.gamelarp.catalog.GameCatalog;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/**
 * Turns what the game form sends into a game in catalog.json's format. Only known fields come
 * through. A draft may have gaps; a published game has everything its page needs.
 */
@Component
class GameCheck {
    static final Set<String> GENRES = Set.of("action", "adventure", "rpg", "horror", "racing", "shooter", "strategy", "indie");
    private static final Set<String> MODES = Set.of("solo", "coop", "couch", "versus");
    private static final Pattern HOURS = Pattern.compile("~\\d{1,4}h");
    private static final Pattern BUNDLED_IMAGE = Pattern.compile("/images/[a-z0-9-]+/[A-Za-z0-9._-]+\\.(jpg|png|webp)");
    /** Most games in the catalog have their large pictures there. */
    private static final Pattern STEAM_IMAGE = Pattern.compile("https://shared\\.akamai\\.steamstatic\\.com/store_item_assets/steam/apps/[A-Za-z0-9._/-]{4,200}\\.jpg");
    private static final Pattern UPLOAD = Pattern.compile("/media/([A-Za-z0-9_-]+\\.jpg)");
    private static final Pattern IGDB = Pattern.compile("https://www\\.igdb\\.com/games/[a-z0-9-]{1,200}");
    private static final Pattern WEB = Pattern.compile("https://[^\\s\"<>]{4,300}");
    /** The one place the site's security policy allows videos from. */
    private static final Pattern STEAM_VIDEO = Pattern.compile("https://video\\.akamai\\.steamstatic\\.com/[^\\s\"<>]{4,400}\\.m3u8");

    private final ObjectMapper mapper;
    private final GameCatalog catalog;
    private final JdbcClient db;

    GameCheck(ObjectMapper mapper, GameCatalog catalog, JdbcClient db) {
        this.mapper = mapper;
        this.catalog = catalog;
        this.db = db;
    }

    ObjectNode clean(String slug, JsonNode in, boolean complete) {
        ObjectNode game = mapper.createObjectNode();
        game.put("slug", slug);
        game.put("title", text(in, "title", "Title", 1, 120));
        game.put("year", number(in, "year", "Release year", 1970, 2100));
        ArrayNode genres = game.putArray("genres");
        texts(in, "genres", "Genres", 8, 20).forEach(genre -> {
            require(GENRES.contains(genre), "Pick genres from the list.");
            genres.add(genre);
        });
        require(!complete || !genres.isEmpty(), "Pick at least one genre.");
        int least = complete ? 1 : 0;
        game.put("tagline", text(in, "tagline", "Tagline", least, 120));
        game.put("description", text(in, "description", "Description", complete ? 20 : 0, 3000));
        game.put("timeSink", hours(in, "timeSink", complete));
        if (in.hasNonNull("fullTime") && !in.path("fullTime").asText().isEmpty()) {
            game.put("fullTime", hours(in, "fullTime", true));
        }
        int pain = number(in, "pain", "Pain level", 1, 5);
        game.put("pain", pain);
        game.put("painBucket", pain <= 2 ? "chill" : pain == 3 ? "mid" : "hard");
        game.put("players", text(in, "players", "Players", least, 80));
        game.put("developer", text(in, "developer", "Developer", least, 120));
        optional(game, in, "publisher", "Publisher", 120, null);
        game.put("platforms", text(in, "platforms", "Platforms", least, 200));
        optional(game, in, "officialUrl", "Store page", 300, WEB);
        ArrayNode shots = game.putArray("screenshots");
        texts(in, "screenshots", "Screenshots", 40, 300).forEach(shot -> shots.add(image(shot)));
        // Leftovers from the first catalog that the old pages still read.
        game.set("hue", in.path("hue").isNumber() ? in.get("hue") : null);
        game.set("artEmoji", in.path("artEmoji").isTextual() && in.get("artEmoji").asText().length() <= 16 ? in.get("artEmoji") : null);
        lines(game, in, "reqMin");
        lines(game, in, "reqRec");
        ArrayNode related = game.putArray("related");
        for (String typed : texts(in, "related", "Similar games", 12, 80)) {
            String other = catalog.canonical(typed);
            require(catalog.contains(other) && !other.equals(slug), "There is no other game called \"" + other + "\".");
            related.add(other);
        }
        for (String art : List.of("coverUrl", "heroUrl")) {
            String url = in.path(art).asText("");
            require(!complete || !url.isEmpty(), art.equals("coverUrl") ? "Add a cover." : "Add a banner.");
            game.put(art, url.isEmpty() ? null : image(url));
        }
        List<String> aliases = texts(in, "aliases", "Other names", 12, 60);
        if (!aliases.isEmpty()) {
            aliases.forEach(game.putArray("aliases")::add);
        }
        facts(game, in.path("facts"));
        if (in.hasNonNull("igdb")) {
            // Where some of the details or pictures came from, to name on the game's page.
            game.put("igdb", text(in, "igdb", "IGDB page", 0, 250));
            require(IGDB.matcher(game.get("igdb").asText()).matches(), "The IGDB page has to start with https://www.igdb.com/games/.");
        }
        JsonNode trailer = in.path("trailer");
        if (trailer.isObject() && !trailer.path("hls").asText().isEmpty()) {
            String url = trailer.path("hls").asText();
            require(STEAM_VIDEO.matcher(url).matches(), "The trailer has to be an .m3u8 address on video.akamai.steamstatic.com.");
            game.putObject("trailer").put("name", text(trailer, "name", "Trailer name", 1, 160)).put("hls", url);
        }
        return game;
    }

    private void facts(ObjectNode game, JsonNode in) {
        if (!in.isObject()) {
            return;
        }
        ObjectNode facts = game.putObject("facts");
        if (in.hasNonNull("app")) {
            facts.put("app", number(in, "app", "Steam number", 1, Integer.MAX_VALUE));
        }
        optional(facts, in, "edition", "Edition", 120, null);
        optional(facts, in, "released", "Release date", 10, Pattern.compile("\\d{4}-\\d{2}-\\d{2}"));
        facts.properties().removeIf(field -> field.getValue().isNull());
        ArrayNode modes = facts.putArray("modes");
        texts(in, "modes", "Play modes", 4, 10).forEach(mode -> {
            require(MODES.contains(mode), "Pick play modes from the list.");
            modes.add(mode);
        });
        String pad = in.path("pad").asText("");
        if (pad.equals("full") || pad.equals("some")) {
            facts.put("pad", pad);
        }
        if (in.path("cross").asBoolean()) {
            facts.put("cross", true);
        }
        List<String> addons = texts(in, "addons", "Add-ons", 60, 160);
        facts.put("dlc", Math.max(addons.size(), in.hasNonNull("dlc") ? number(in, "dlc", "Number of add-ons", 0, 2000) : 0));
        if (!addons.isEmpty()) {
            addons.forEach(facts.putArray("addons")::add);
        }
    }

    /** Only pictures the site may show: the ones that came with it, uploads, and Steam's own. */
    private String image(String url) {
        var upload = UPLOAD.matcher(url);
        boolean here = upload.matches()
                ? db.sql("SELECT COUNT(*) FROM media WHERE name = ? AND kind IN ('COVER', 'SHOT')").param(upload.group(1)).query(Integer.class).single() > 0
                : STEAM_IMAGE.matcher(url).matches() || BUNDLED_IMAGE.matcher(url).matches() && new ClassPathResource("public" + url).exists();
        require(here, "One of the pictures isn't on this site. Upload it first.");
        return url;
    }

    private static String hours(JsonNode in, String field, boolean needed) {
        String text = in.path(field).asText("").strip();
        require(!needed && text.isEmpty() || HOURS.matcher(text).matches(), "Give the hours as a whole number.");
        return text;
    }

    private static void lines(ObjectNode game, JsonNode in, String field) {
        List<String> lines = texts(in, field, "PC requirements", 40, 400);
        if (lines.isEmpty()) {
            game.putNull(field);
        } else {
            lines.forEach(game.putArray(field)::add);
        }
    }

    private static void optional(ObjectNode out, JsonNode in, String field, String label, int max, Pattern shape) {
        String text = text(in, field, label, 0, max);
        require(text.isEmpty() || shape == null || shape.matcher(text).matches(), label + " doesn't look right.");
        out.put(field, text.isEmpty() ? null : text);
    }

    private static String text(JsonNode in, String field, String label, int min, int max) {
        String text = in.path(field).isNull() ? "" : in.path(field).asText("").strip();
        require(text.length() >= min, label + " is missing" + (min > 1 ? " or too short." : "."));
        require(text.length() <= max, label + " has to stay under " + (max + 1) + " characters.");
        return text;
    }

    private static List<String> texts(JsonNode in, String field, String label, int maxCount, int maxLength) {
        Set<String> found = new LinkedHashSet<>();
        for (JsonNode item : in.path(field)) {
            String text = item.asText("").strip();
            require(text.length() <= maxLength, label + ": one of the lines is too long.");
            if (!text.isEmpty()) {
                found.add(text);
            }
        }
        require(found.size() <= maxCount, label + ": keep it to " + maxCount + ".");
        return List.copyOf(found);
    }

    private static int number(JsonNode in, String field, String label, int min, int max) {
        JsonNode value = in.path(field);
        require(value.isIntegralNumber() && value.canConvertToInt() && value.asInt() >= min && value.asInt() <= max,
                label + " has to be a whole number from " + min + (max == Integer.MAX_VALUE ? " up." : " to " + max + "."));
        return value.asInt();
    }

    private static void require(boolean fine, String message) {
        if (!fine) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
        }
    }
}
