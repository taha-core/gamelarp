package com.gamelarp.library;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.List;

/** One game in one player's library: a row of library_entries. Its dates are UTC. */
class LibraryEntry {
    /** Null until it is saved. */
    Long id;
    final long userId;
    final String gameSlug;
    /** What the row holds now, to tell whether there is anything to save. */
    List<Object> saved;
    LocalDateTime updatedAt;

    private LibraryStatus status;
    private int hoursPlayed;
    private String notes;
    /** Time without a date; dated time is in play_sessions. */
    private int undatedMinutes;
    /** What a connected account reports, or null. */
    private Integer providerMinutes;
    private String provider;
    private LocalDateTime providerSyncedAt;
    private TimeSource timeSource = TimeSource.MANUAL;
    private boolean timeConflict;
    private LocalDateTime addedAt = LocalDateTime.now(ZoneOffset.UTC);

    LibraryEntry(long userId, String gameSlug, LibraryStatus status) {
        this.userId = userId;
        this.gameSlug = gameSlug;
        this.status = status;
    }

    LibraryEntry(ResultSet rs, int row) throws SQLException {
        id = rs.getLong("id");
        userId = rs.getLong("user_id");
        gameSlug = rs.getString("game_slug");
        status = LibraryStatus.valueOf(rs.getString("status"));
        hoursPlayed = rs.getInt("hours_played");
        notes = rs.getString("notes");
        undatedMinutes = rs.getInt("undated_minutes");
        providerMinutes = rs.getObject("provider_minutes", Integer.class);
        provider = rs.getString("provider");
        providerSyncedAt = rs.getObject("provider_synced_at", LocalDateTime.class);
        timeSource = TimeSource.valueOf(rs.getString("time_source"));
        timeConflict = rs.getBoolean("time_conflict");
        addedAt = rs.getObject("added_at", LocalDateTime.class);
        updatedAt = rs.getObject("updated_at", LocalDateTime.class);
        saved = values();
    }

    /** Everything that can change, in the order LibraryRepository writes it. */
    List<Object> values() {
        return Arrays.asList(status.name(), hoursPlayed, notes, undatedMinutes, providerMinutes, provider, providerSyncedAt,
                timeSource.name(), timeConflict, addedAt);
    }

    private static Instant instant(LocalDateTime utc) {
        return utc == null ? null : utc.toInstant(ZoneOffset.UTC);
    }

    private static LocalDateTime utc(Instant time) {
        return time == null ? null : LocalDateTime.ofInstant(time, ZoneOffset.UTC);
    }

    Long getId() {
        return id;
    }

    long getUserId() {
        return userId;
    }

    String getGameSlug() {
        return gameSlug;
    }

    LibraryStatus getStatus() {
        return status;
    }

    void setStatus(LibraryStatus status) {
        this.status = status;
    }

    int getHoursPlayed() {
        return hoursPlayed;
    }

    void setHoursPlayed(int hoursPlayed) {
        this.hoursPlayed = hoursPlayed;
    }

    String getNotes() {
        return notes;
    }

    void setNotes(String notes) {
        this.notes = notes;
    }

    int getUndatedMinutes() {
        return undatedMinutes;
    }

    void setUndatedMinutes(int undatedMinutes) {
        this.undatedMinutes = undatedMinutes;
    }

    Integer getProviderMinutes() {
        return providerMinutes;
    }

    String getProvider() {
        return provider;
    }

    Instant getProviderSyncedAt() {
        return instant(providerSyncedAt);
    }

    void setProviderTime(String provider, Integer minutes, Instant syncedAt) {
        this.provider = provider;
        this.providerMinutes = minutes;
        this.providerSyncedAt = utc(syncedAt);
    }

    TimeSource getTimeSource() {
        return timeSource;
    }

    void setTimeSource(TimeSource timeSource) {
        this.timeSource = timeSource;
        this.timeConflict = false;
    }

    boolean isTimeConflict() {
        return timeConflict;
    }

    void setTimeConflict(boolean timeConflict) {
        this.timeConflict = timeConflict;
    }

    Instant getAddedAt() {
        return instant(addedAt);
    }

    void setAddedAt(Instant addedAt) {
        this.addedAt = utc(addedAt);
    }

    Instant getUpdatedAt() {
        return instant(updatedAt);
    }
}
