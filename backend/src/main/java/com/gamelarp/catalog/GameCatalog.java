package com.gamelarp.catalog;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashSet;
import java.util.Set;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

/**
 * The games that exist on the site. Read from the React app's src/data/catalog.json, which the
 * Maven build copies to data/catalog.json, so the frontend and the API share one list.
 */
@Component
public class GameCatalog {

    private final Set<String> slugs;

    public GameCatalog(ObjectMapper mapper) throws IOException {
        Set<String> found = new HashSet<>();
        try (InputStream in = new ClassPathResource("data/catalog.json").getInputStream()) {
            for (JsonNode game : mapper.readTree(in).path("games")) {
                found.add(game.path("slug").asText());
            }
        }
        if (found.isEmpty()) {
            throw new IllegalStateException("data/catalog.json lists no games");
        }
        this.slugs = Set.copyOf(found);
    }

    public boolean contains(String slug) {
        return slugs.contains(slug);
    }

    public int size() {
        return slugs.size();
    }
}
