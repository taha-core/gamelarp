package com.gamelarp.review;

import com.gamelarp.account.AppUserDetails;
import com.gamelarp.catalog.GameCatalog;
import com.gamelarp.feature.Features;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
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

    private final ReviewRepository reviews;
    private final GameCatalog catalog;
    private final PlayerReviews playerReviews;
    private final Features features;

    public ReviewController(ReviewRepository reviews, GameCatalog catalog, PlayerReviews playerReviews, Features features) {
        this.reviews = reviews;
        this.catalog = catalog;
        this.playerReviews = playerReviews;
        this.features = features;
    }

    @GetMapping
    public List<ReviewResponse> list(@PathVariable String slug, @AuthenticationPrincipal AppUserDetails me) {
        requireGame(slug);
        if (features.on("community")) {
            return playerReviews.list(slug, me == null ? 0 : me.getId());
        }
        return reviews.findByGameSlugAndPublishedTrueOrderByCreatedAtDescIdDesc(slug).stream()
                .map(ReviewResponse::from)
                .toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ReviewResponse create(@PathVariable String slug, @Valid @RequestBody ReviewRequest request,
                                 @AuthenticationPrincipal AppUserDetails me) {
        requireGame(slug);
        if (me != null && request.asPlayer() && features.on("community")) {
            return playerReviews.create(me, slug, request);
        }
        return ReviewResponse.from(reviews.save(new Review(slug, request)));
    }

    private void requireGame(String slug) {
        if (!catalog.contains(slug)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "There is no game called \"" + slug + "\".");
        }
    }
}
