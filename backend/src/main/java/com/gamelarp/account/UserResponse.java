package com.gamelarp.account;

import java.time.Instant;

/** A player as the site sees them. Never includes the password hash. */
public record UserResponse(Long id, String username, String email, Instant createdAt) {

    public static UserResponse from(User user) {
        return new UserResponse(user.getId(), user.getUsername(), user.getEmail(), user.getCreatedAt());
    }
}
