package com.gamelarp.library;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** Request and response bodies for /api/library. */
public final class LibraryRequests {
    static final String HOURS = "Hours played must be a whole number between 0 and 9999.";
    static final String NOTES = "Notes can be up to 2000 characters.";
    static final String MINUTES = "A session is between 1 minute and 24 hours.";

    private LibraryRequests() {}

    /** POST /api/library. Hours and notes are optional. */
    public record Add(
            @NotBlank(message = "Pick a game.") String gameSlug,
            @NotNull(message = "Pick a status.") LibraryStatus status,
            @Min(value = 0, message = HOURS) @Max(value = 9999, message = HOURS) Integer hoursPlayed,
            @Size(max = 2000, message = NOTES) String notes) {}

    /**
     * PATCH /api/library/{slug}. A missing field is left as it is; notes "" clears the note.
     *
     * @param replaying true starts a replay and keeps the completion so far; false stops it
     * @param completion with status COMPLETED: MAIN (finished the main game) or FULL (100%)
     * @param day the player's today, which a server in another time zone can't know
     */
    public record Update(
            LibraryStatus status,
            @Min(value = 0, message = HOURS) @Max(value = 9999, message = HOURS) Integer hoursPlayed,
            @Size(max = 2000, message = NOTES) String notes,
            Boolean replaying,
            Completion completion,
            TimeSource timeSource,
            LocalDate day) {}

    /** MAIN: finished the main game. FULL: did everything the player set out to do in it. */
    public enum Completion { MAIN, FULL }

    /** One time through the game. completedOn is null when the date is not known. */
    public record Run(long id, int run, boolean completed, Completion kind, LocalDate startedOn, LocalDate completedOn) {}

    /** PATCH /api/library/{slug}/runs/{id}. completedOn null: the date is not known. */
    public record RunUpdate(@NotNull(message = "Pick what you finished.") Completion kind, LocalDate completedOn) {}

    public record Session(long id, String gameSlug, LocalDate playedOn, int minutes, String note, String source) {}

    /** POST and PUT /api/library/{slug}/sessions. */
    public record SessionUpdate(
            @NotNull(message = "Pick the day you played.") LocalDate playedOn,
            @NotNull(message = MINUTES) @Min(value = 1, message = MINUTES) @Max(value = 1440, message = MINUTES)
            Integer minutes,
            @Size(max = 200, message = "A session note can be up to 200 characters.") String note) {}

    /** POST /api/library/{slug}/nudge: the plus and minus buttons, an hour at a time. */
    public record Nudge(@NotNull Integer hours, LocalDate day) {}

    /**
     * One game in the library. The first six fields are what the first version of the site knew;
     * the rest was added later.
     */
    public record Entry(
            String gameSlug,
            LibraryStatus status,
            int hoursPlayed,
            String notes,
            Instant addedAt,
            Instant updatedAt,
            int minutesPlayed,
            int undatedMinutes,
            LocalDate lastPlayedOn,
            boolean replaying,
            List<Run> runs,
            TimeSource timeSource,
            String provider,
            Integer providerMinutes,
            Instant providerSyncedAt,
            boolean timeConflict) {}
}
