package com.gamelarp.library;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;

/** Request and response bodies for /api/library. */
public final class LibraryRequests {

    static final String HOURS = "Hours played must be a whole number between 0 and 9999.";
    static final String NOTES = "Notes can be up to 2000 characters.";

    private LibraryRequests() {}

    /** POST /api/library. Hours and notes are optional. */
    public record Add(
            @NotBlank(message = "Pick a game.") String gameSlug,
            @NotNull(message = "Pick a status.") LibraryStatus status,
            @Min(value = 0, message = HOURS) @Max(value = 9999, message = HOURS) Integer hoursPlayed,
            @Size(max = 2000, message = NOTES) String notes) {}

    /** PATCH /api/library/{slug}. A missing field is left as it is; notes "" clears the note. */
    public record Update(
            LibraryStatus status,
            @Min(value = 0, message = HOURS) @Max(value = 9999, message = HOURS) Integer hoursPlayed,
            @Size(max = 2000, message = NOTES) String notes) {}

    public record Entry(
            String gameSlug,
            LibraryStatus status,
            int hoursPlayed,
            String notes,
            Instant addedAt,
            Instant updatedAt) {

        static Entry from(LibraryEntry entry) {
            return new Entry(entry.getGameSlug(), entry.getStatus(), entry.getHoursPlayed(), entry.getNotes(),
                    entry.getAddedAt(), entry.getUpdatedAt());
        }
    }
}
