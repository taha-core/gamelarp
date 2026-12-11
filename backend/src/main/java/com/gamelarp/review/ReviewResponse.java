package com.gamelarp.review;

import java.time.Instant;

/** A review as the site receives it. */
public record ReviewResponse(
        Long id,
        String gameSlug,
        int rating,
        String vibe,
        String authorName,
        Integer hoursPlayed,
        String body,
        boolean containsSpoilers,
        Instant createdAt) {

    static ReviewResponse from(Review review) {
        return new ReviewResponse(
                review.getId(),
                review.getGameSlug(),
                review.getRating(),
                review.getVibe(),
                review.getAuthorName(),
                review.getHoursPlayed(),
                review.getBody(),
                review.isContainsSpoilers(),
                review.getCreatedAt());
    }
}
