package com.gamelarp.review;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.gamelarp.community.Player;
import java.time.Instant;

/**
 * A review as the site receives it. The fields after createdAt came with the community features
 * and are left out while those are off.
 */
public record ReviewResponse(
        Long id,
        String gameSlug,
        int rating,
        String vibe,
        String authorName,
        Integer hoursPlayed,
        String body,
        boolean containsSpoilers,
        Instant createdAt,
        @JsonInclude(JsonInclude.Include.NON_NULL) Extra community) {

    /**
     * player is null for a guest's review. liked: what the reader answered, null for nothing yet.
     */
    public record Extra(Player player, boolean mine, Instant editedAt, int likes, int dislikes, Boolean liked, int replies) {}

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
                review.getCreatedAt(),
                null);
    }
}
