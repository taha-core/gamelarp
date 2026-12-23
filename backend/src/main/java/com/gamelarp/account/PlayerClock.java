package com.gamelarp.account;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/** What day it is for a player. The database itself keeps UTC. */
@Component
public class PlayerClock {
    private final JdbcClient db;

    public PlayerClock(JdbcClient db) {
        this.db = db;
    }

    public LocalDateTime now() {
        return LocalDateTime.now(ZoneOffset.UTC);
    }

    public ZoneId zone(long userId) {
        return db.sql("SELECT timezone FROM user_settings WHERE user_id = ? AND timezone IS NOT NULL")
                .param(userId).query(String.class).optional().map(ZoneId::of).orElse(ZoneOffset.UTC);
    }

    /** The day it was for the player at that moment. */
    public LocalDate day(long userId, Instant moment) {
        return LocalDate.ofInstant(moment, zone(userId));
    }

    /** The day the player's browser says it is, if that can be true anywhere on Earth right now. */
    public LocalDate today(long userId, LocalDate claimed) {
        if (claimed != null && Math.abs(Duration.between(now(), claimed.atTime(12, 0)).toHours()) <= 38) {
            return claimed;
        }
        return LocalDate.now(zone(userId));
    }

    public void requirePast(LocalDate day) {
        if (day.isAfter(now().toLocalDate().plusDays(1))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Pick a day that has already happened.");
        }
        if (day.getYear() < 1970) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Pick a day after 1970.");
        }
    }
}
