package com.gamelarp.account;

import java.time.Instant;

/** A player as they see themselves. Never includes the password hash. */
public record UserResponse(Long id, String username, String email, Instant createdAt, String displayName, String role,
                           boolean emailVerified) {

    public static UserResponse from(User user) {
        return new UserResponse(user.id(), user.username(), user.email(), user.createdAt(),
                user.displayName(), user.role(), user.emailVerifiedAt() != null);
    }
}
