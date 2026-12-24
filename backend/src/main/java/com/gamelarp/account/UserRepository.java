package com.gamelarp.account;

import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
public class UserRepository {
    private static final String SELECT = "SELECT id, username, email, password_hash, created_at, role, display_name, email_verified_at, "
            + "session_version, suspended_at, suspended_reason, totp_enabled_at FROM users WHERE ";

    private final JdbcClient db;

    public UserRepository(JdbcClient db) {
        this.db = db;
    }

    public Optional<User> findById(long id) {
        return db.sql(SELECT + "id = ?").param(id).query(User.class).optional();
    }

    public Optional<User> findByEmail(String email) {
        return db.sql(SELECT + "email = ?").param(email).query(User.class).optional();
    }

    public boolean existsByEmail(String email) {
        return findByEmail(email).isPresent();
    }

    /** Somebody who comes through Steam or Discord has no email and no password yet. */
    public User add(String username, String email, String passwordHash) {
        var key = new GeneratedKeyHolder();
        db.sql("INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)").params(username, email, passwordHash).update(key, "id");
        return findById(key.getKey().longValue()).orElseThrow();
    }
}
