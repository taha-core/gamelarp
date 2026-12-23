package com.gamelarp.account;

import java.time.Instant;

/** A player as they see themselves. Never includes the password hash. */
public record UserResponse(Long id, String username, String email, Instant createdAt, String displayName, String role,
                           boolean emailVerified) {

    public static UserResponse from(User user) {
        return new UserResponse(user.getId(), user.getUsername(), user.getEmail(), user.getCreatedAt(),
                user.getDisplayName(), user.getRole(), user.getEmailVerifiedAt() != null);
    }
}
