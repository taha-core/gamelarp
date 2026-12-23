package com.gamelarp.connect;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gamelarp.catalog.GameCatalog;
import java.io.IOException;
import java.io.InputStream;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Finds the catalog game behind a store's number. The number decides; a title alone never does,
 * because editions and remakes share titles. What only looks alike waits for staff.
 */
@Component
public class GameMatcher {
    /** What it is: a slug, or nothing with the slug it resembles (likely), or nothing at all. */
    record Match(String slug, String likely) {
        static final Match NONE = new Match(null, null);
    }

    private static final String EDITION = "\\b(the|game of the year|goty|definitive|complete|ultimate|deluxe|gold|enhanced|special|legacy|"
            + "directors? cut|remastered|remaster|remake|reloaded|anniversary|edition|collection|classic|hd|vr|demo|beta|playtest)\\b";

    private final JdbcClient db;
    private final GameCatalog catalog;
    private final JsonNode facts;

    public GameMatcher(JdbcClient db, GameCatalog catalog, ObjectMapper mapper) throws IOException {
        this.db = db;
        this.catalog = catalog;
        try (InputStream in = new ClassPathResource("data/facts.json").getInputStream()) {
            this.facts = mapper.readTree(in).path("games");
        }
    }

    /** Steam's number for each game of the catalog that has one. */
    public Map<String, String> steamNumbers() {
        Map<String, String> apps = new HashMap<>();
        facts.fields().forEachRemaining(fact -> apps.put(catalog.canonical(fact.getKey()), fact.getValue().path("app").asText("")));
        for (JsonNode game : catalog.published()) {
            // Facts entered on the site come before those the site was built with.
            if (game.has("facts")) {
                apps.put(game.path("slug").asText(), game.path("facts").path("app").asText(""));
            }
        }
        apps.entrySet().removeIf(app -> app.getValue().isEmpty() || !catalog.contains(app.getKey()));
        return apps;
    }

    /** The edition those numbers stand for, where it isn't the plain game. */
    public Map<String, String> editions() {
        Map<String, String> editions = new HashMap<>();
        facts.fields().forEachRemaining(fact -> {
            if (fact.getValue().hasNonNull("edition")) {
                editions.put(catalog.canonical(fact.getKey()), fact.getValue().path("edition").asText());
            }
        });
        return editions;
    }

    /** Matches a whole list at once, so the tables are read only once. */
    class Lookup {
        private record Decided(String externalId, String gameSlug, String state) {}

        private final Map<String, String> byApp = new HashMap<>();
        private final Map<String, String> byTitle = new HashMap<>();
        private final Map<String, Decided> decided = new HashMap<>();

        Lookup(String provider) {
            steamNumbers().forEach((slug, app) -> byApp.put(app, slug));
            catalog.published().forEach(game -> byTitle.putIfAbsent(plain(game.path("title").asText()), game.path("slug").asText()));
            db.sql("SELECT external_id, game_slug, state FROM provider_games WHERE provider = ? AND state <> 'REVIEW'").param(provider)
                    .query(Decided.class).list().forEach(row -> decided.put(row.externalId(), row));
        }

        Match find(String externalId, String title) {
            Decided staff = decided.get(externalId);
            if (staff != null) {
                return staff.state().equals("MATCHED") ? new Match(catalog.canonical(staff.gameSlug()), null) : Match.NONE;
            }
            String slug = byApp.get(externalId);
            return slug != null ? new Match(slug, null) : new Match(null, byTitle.get(plain(title)));
        }
    }

    /** Puts what only looks alike on the list for staff; what is on it already stays as it is. */
    void ask(String provider, String externalId, String title, String likely) {
        int known = db.sql("SELECT COUNT(*) FROM provider_games WHERE provider = ? AND external_id = ?").params(provider, externalId)
                .query(Integer.class).single();
        if (known == 0) {
            db.sql("INSERT INTO provider_games (provider, external_id, title, game_slug, state) VALUES (?, ?, ?, ?, 'REVIEW')")
                    .params(provider, externalId, title.length() > 200 ? title.substring(0, 200) : title, likely).update();
        }
    }

    /** "DARK SOULS™: Prepare To Die Edition" and "Dark Souls" don't become equal; "Dark Souls Remastered" and "Dark Souls" do. */
    static String plain(String title) {
        String text = Normalizer.normalize(title, Normalizer.Form.NFD).replaceAll("[\\p{M}™®©'’.]", "").toLowerCase(Locale.ROOT)
                .replaceAll("[^\\p{L}\\p{N}]+", " ").replaceAll(EDITION, " ").replaceAll("\\s+", " ").strip();
        return text.isEmpty() ? title.toLowerCase(Locale.ROOT) : text;
    }

    static List<String> firstTitles(List<String> titles, int max) {
        List<String> sorted = new ArrayList<>(titles);
        sorted.sort(String.CASE_INSENSITIVE_ORDER);
        return sorted.subList(0, Math.min(max, sorted.size()));
    }
}
