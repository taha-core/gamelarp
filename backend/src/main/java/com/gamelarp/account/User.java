package com.gamelarp.account;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.time.Instant;

/** A player account. Table definition: src/main/resources/db/migration. */
@Entity
@Table(name = "users")
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String username;

    /** Stored in lower case; it is what players log in with. Null for those who only use Steam or Discord. */
    private String email;

    /** A one-way hash such as {bcrypt}$2a$10$...; the password itself is never stored. Null like the email. */
    @Column(name = "password_hash")
    private String passwordHash;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    /** PLAYER, MODERATOR or ADMIN. Like the fields below it changes through AccountService, not here. */
    @Column(updatable = false)
    private String role = "PLAYER";

    @Column(name = "display_name", updatable = false)
    private String displayName;

    @Column(name = "email_verified_at", updatable = false)
    private Instant emailVerifiedAt;

    @Column(name = "session_version", updatable = false)
    private int sessionVersion;

    @Column(name = "suspended_at", updatable = false)
    private Instant suspendedAt;

    @Column(name = "suspended_reason", updatable = false)
    private String suspendedReason;

    @Column(name = "totp_enabled_at", updatable = false)
    private Instant totpEnabledAt;

    protected User() {
        // for JPA
    }

    public User(String username, String email, String passwordHash) {
        this.username = username;
        this.email = email;
        this.passwordHash = passwordHash;
    }

    @PrePersist
    void onCreate() {
        createdAt = Instant.now();
    }

    public Long getId() {
        return id;
    }

    public String getUsername() {
        return username;
    }

    public String getEmail() {
        return email;
    }

    public String getPasswordHash() {
        return passwordHash;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public String getRole() {
        return role;
    }

    public String getDisplayName() {
        return displayName;
    }

    public Instant getEmailVerifiedAt() {
        return emailVerifiedAt;
    }

    public int getSessionVersion() {
        return sessionVersion;
    }

    public Instant getSuspendedAt() {
        return suspendedAt;
    }

    public String getSuspendedReason() {
        return suspendedReason;
    }

    public Instant getTotpEnabledAt() {
        return totpEnabledAt;
    }
}
