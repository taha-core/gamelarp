package com.gamelarp.review;

import com.gamelarp.feature.Feature;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** The average of the published reviews, for every game that has any. */
@RestController
@Feature("discovery")
public class RatingsController {
    public record Rating(double average, int count) {}

    private final JdbcClient db;

    public RatingsController(JdbcClient db) {
        this.db = db;
    }

    @GetMapping("/api/ratings")
    public Map<String, Rating> ratings() {
        return db.sql("SELECT game_slug, AVG(rating * 1.0), COUNT(*) FROM reviews WHERE is_published = TRUE GROUP BY game_slug")
                .query((rs, n) -> Map.entry(rs.getString(1), new Rating(rs.getDouble(2), rs.getInt(3)))).list().stream()
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
    }
}
