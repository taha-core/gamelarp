package com.gamelarp.review;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.time.Instant;

/** A player's review of one game. Table definition: src/main/resources/db/migration. */
@Entity
@Table(name = "reviews")
public class Review {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "game_slug", nullable = false)
    private String gameSlug;

    @Column(name = "author_name", nullable = false)
    private String authorName;

    @Column(nullable = false)
    private int rating;

    @Column(nullable = false)
    private String vibe;

    @Column(name = "hours_played")
    private Integer hoursPlayed;

    @Column(nullable = false)
    private String body;

    @Column(name = "contains_spoilers", nullable = false)
    private boolean containsSpoilers;

    @Column(name = "is_published", nullable = false)
    private boolean published = true;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected Review() {
        // for JPA
    }

    public Review(String gameSlug, ReviewRequest request) {
        this.gameSlug = gameSlug;
        this.authorName = request.authorName();
        this.rating = request.rating();
        this.vibe = request.vibe();
        this.hoursPlayed = request.hoursPlayed();
        this.body = request.body();
        this.containsSpoilers = request.containsSpoilers();
    }

    @PrePersist
    void onCreate() {
        if (createdAt == null) {
            createdAt = Instant.now();
        }
    }

    public Long getId() {
        return id;
    }

    public String getGameSlug() {
        return gameSlug;
    }

    public String getAuthorName() {
        return authorName;
    }

    public int getRating() {
        return rating;
    }

    public String getVibe() {
        return vibe;
    }

    public Integer getHoursPlayed() {
        return hoursPlayed;
    }

    public String getBody() {
        return body;
    }

    public boolean isContainsSpoilers() {
        return containsSpoilers;
    }

    public boolean isPublished() {
        return published;
    }

    public void setPublished(boolean published) {
        this.published = published;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }
}
