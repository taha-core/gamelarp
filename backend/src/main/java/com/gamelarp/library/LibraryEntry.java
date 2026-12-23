package com.gamelarp.library;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import java.time.Instant;
import org.hibernate.annotations.SQLRestriction;

/** One game in one player's library. Table definition: src/main/resources/db/migration. */
@Entity
@Table(name = "library_entries")
@SQLRestriction("removed_at IS NULL")
public class LibraryEntry {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "game_slug", nullable = false)
    private String gameSlug;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private LibraryStatus status;

    @Column(name = "hours_played", nullable = false)
    private int hoursPlayed;

    private String notes;

    /** Time without a date; dated time is in play_sessions. */
    @Column(name = "undated_minutes", nullable = false)
    private int undatedMinutes;

    /** What a connected account reports, or null. */
    @Column(name = "provider_minutes")
    private Integer providerMinutes;

    private String provider;

    @Column(name = "provider_synced_at")
    private Instant providerSyncedAt;

    @Enumerated(EnumType.STRING)
    @Column(name = "time_source", nullable = false)
    private TimeSource timeSource = TimeSource.MANUAL;

    @Column(name = "time_conflict", nullable = false)
    private boolean timeConflict;

    @Column(name = "added_at", nullable = false)
    private Instant addedAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected LibraryEntry() {
        // for JPA
    }

    LibraryEntry(Long userId, String gameSlug, LibraryStatus status) {
        this.userId = userId;
        this.gameSlug = gameSlug;
        this.status = status;
    }

    @PrePersist
    void onCreate() {
        if (addedAt == null) {
            addedAt = Instant.now();
        }
        updatedAt = Instant.now();
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }

    public Long getId() {
        return id;
    }

    public Long getUserId() {
        return userId;
    }

    public String getGameSlug() {
        return gameSlug;
    }

    public LibraryStatus getStatus() {
        return status;
    }

    void setStatus(LibraryStatus status) {
        this.status = status;
    }

    public int getHoursPlayed() {
        return hoursPlayed;
    }

    void setHoursPlayed(int hoursPlayed) {
        this.hoursPlayed = hoursPlayed;
    }

    public String getNotes() {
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
        return providerSyncedAt;
    }

    void setProviderTime(String provider, Integer minutes, Instant syncedAt) {
        this.provider = provider;
        this.providerMinutes = minutes;
        this.providerSyncedAt = syncedAt;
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

    public Instant getAddedAt() {
        return addedAt;
    }

    void setAddedAt(Instant addedAt) {
        this.addedAt = addedAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }
}
