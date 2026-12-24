package com.gamelarp.review;

import com.gamelarp.account.AppUserDetails;
import com.gamelarp.catalog.GameCatalog;
import com.gamelarp.feature.Features;
import com.gamelarp.web.RateLimit;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/games/{slug}/reviews")
public class ReviewController {

    private final JdbcClient db;
    private final GameCatalog catalog;
    private final PlayerReviews playerReviews;
    private final Features features;
    private final RateLimit limits;

    public ReviewController(JdbcClient db, GameCatalog catalog, PlayerReviews playerReviews, Features features, RateLimit limits) {
        this.db = db;
        this.catalog = catalog;
        this.playerReviews = playerReviews;
        this.features = features;
        this.limits = limits;
    }

    @GetMapping
    public List<ReviewResponse> list(@PathVariable String slug, @AuthenticationPrincipal AppUserDetails me) {
        requireGame(slug);
        List<ReviewResponse> reviews = playerReviews.list(slug, me == null ? 0 : me.getId());
        return features.on("community") ? reviews : reviews.stream().map(ReviewResponse::plain).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ReviewResponse create(@PathVariable String slug, @Valid @RequestBody ReviewRequest request,
                                 @AuthenticationPrincipal AppUserDetails me, HttpServletRequest http) {
        requireGame(slug);
        if (me != null && request.asPlayer() && features.on("community")) {
            return playerReviews.create(me, slug, request);
        }
        limits.checkAddress("review", http.getRemoteAddr(), 10, Duration.ofHours(1));
        var key = new GeneratedKeyHolder();
        db.sql("INSERT INTO reviews (game_slug, author_name, rating, vibe, hours_played, body, contains_spoilers) VALUES (?, ?, ?, ?, ?, ?, ?)")
                .params(slug, request.authorName(), request.rating(), request.vibe(), request.hoursPlayed(), request.body(), request.containsSpoilers())
                .update(key, "id");
        return new ReviewResponse(key.getKey().longValue(), slug, request.rating(), request.vibe(), request.authorName(), request.hoursPlayed(),
                request.body(), request.containsSpoilers(), Instant.now(), null);
    }

    private void requireGame(String slug) {
        if (!catalog.contains(slug)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "There is no game called \"" + slug + "\".");
        }
    }
}
