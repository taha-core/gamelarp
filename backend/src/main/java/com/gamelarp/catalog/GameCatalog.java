package com.gamelarp.catalog;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.StreamSupport;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

/**
 * The games that exist on the site. Read from the React app's src/data/catalog.json, which the
 * Maven build copies to data/catalog.json, so the frontend and the API share one list. Changes made
 * in the admin area are laid over it (CatalogAdmin calls {@link #overlay}).
 */
@Component
public class GameCatalog {
    private final JsonNode bundled;
    private final Map<String, JsonNode> bundledGames;
    /** Published and archived games: a player's history can still point at an archived one. */
    private volatile Map<String, JsonNode> games;
    private volatile Map<String, JsonNode> published;
    private volatile Map<String, String> moved = Map.of();

    public GameCatalog(ObjectMapper mapper) throws IOException {
        try (InputStream in = new ClassPathResource("data/catalog.json").getInputStream()) {
            bundled = mapper.readTree(in);
        }
        Map<String, JsonNode> found = new LinkedHashMap<>();
        bundled.path("games").forEach(game -> found.put(game.path("slug").asText(), game));
        if (found.isEmpty()) {
            throw new IllegalStateException("data/catalog.json lists no games");
        }
        bundledGames = found;
        games = found;
        published = found;
    }

    public JsonNode bundled() {
        return bundled;
    }

    public Map<String, JsonNode> bundledGames() {
        return bundledGames;
    }

    public void overlay(Map<String, JsonNode> all, Map<String, JsonNode> publishedOnly, Map<String, String> oldSlugs) {
        games = all;
        published = publishedOnly;
        moved = oldSlugs;
    }

    /** The slug a game has now. */
    public String canonical(String slug) {
        return moved.getOrDefault(slug, slug);
    }

    /** Whether there is, or was, a game with this slug. */
    public boolean contains(String slug) {
        return games.containsKey(slug);
    }

    /** Whether players can find it now. */
    public boolean isPublished(String slug) {
        return published.containsKey(slug);
    }

    public Collection<JsonNode> published() {
        return published.values();
    }

    public JsonNode get(String slug) {
        return games.get(slug);
    }

    public String title(String slug) {
        JsonNode game = games.get(slug);
        return game == null ? slug : game.path("title").asText();
    }

    public List<String> genres(String slug) {
        JsonNode game = games.get(slug);
        return game == null ? List.of()
                : StreamSupport.stream(game.path("genres").spliterator(), false).map(JsonNode::asText).toList();
    }

    public int size() {
        return published.size();
    }
}
