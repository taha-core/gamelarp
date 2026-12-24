package com.gamelarp.account;

import java.time.Instant;

/**
 * A row of the users table. It changes through AccountService, never here.
 *
 * @param email        in lower case, and what players log in with. Null for those who only use Steam or Discord
 * @param passwordHash a one-way hash such as {bcrypt}$2a$10$...; the password itself is never stored. Null like the email
 * @param role         PLAYER, MODERATOR or ADMIN
 */
public record User(long id, String username, String email, String passwordHash, Instant createdAt, String role, String displayName,
                   Instant emailVerifiedAt, int sessionVersion, Instant suspendedAt, String suspendedReason, Instant totpEnabledAt) {}
