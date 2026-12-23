package com.gamelarp.review;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * The JSON body of POST /api/games/{slug}/reviews. The messages match the ones the site shows,
 * so a request refused here reads the same as the form's own check.
 */
public record ReviewRequest(
        @NotNull(message = RATING) @Min(value = 1, message = RATING) @Max(value = 5, message = RATING)
        Integer rating,

        @NotNull(message = VIBE) @Pattern(regexp = "🔥 Peak|😭 Emotional|💀 Brutal|🥱 Mid", message = VIBE)
        String vibe,

        @NotBlank(message = AUTHOR) @Size(max = 40, message = AUTHOR)
        String authorName,

        @Min(value = 0, message = HOURS) @Max(value = 9999, message = HOURS)
        Integer hoursPlayed,

        @NotNull(message = BODY) @Size(min = 20, max = 1200, message = BODY)
        String body,

        boolean containsSpoilers,

        // Signed with the account the player is logged in to. Without it, a review by name only.
        boolean asPlayer) {

    static final String RATING = "Pick a star rating from 1 to 5.";
    static final String VIBE = "Pick a vibe tag for your review.";
    static final String AUTHOR = "Enter a name or handle (1–40 characters).";
    static final String HOURS = "Hours played must be a whole number between 0 and 9999.";
    static final String BODY = "Write at least 20 characters (max 1200) for your review.";

    /** Surrounding spaces don't count towards the length limits and aren't stored. */
    public ReviewRequest {
        authorName = authorName == null ? null : authorName.trim();
        body = body == null ? null : body.trim();
    }

    /** A review by name only. */
    public ReviewRequest(Integer rating, String vibe, String authorName, Integer hoursPlayed, String body, boolean containsSpoilers) {
        this(rating, vibe, authorName, hoursPlayed, body, containsSpoilers, false);
    }
}
