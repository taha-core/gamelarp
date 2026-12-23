package com.gamelarp.web;

import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/**
 * Counts attempts per key ("login:ada@example.com") and refuses the ones over the limit.
 * shortcut: counts live in this server's memory, move them to the database when there is a second server.
 */
@Component
public class RateLimit {
    private record Window(Instant ends, int used) {}

    private final ConcurrentHashMap<String, Window> windows = new ConcurrentHashMap<>();

    public void check(String key, int max, Duration per) {
        if (!allow(key, max, per)) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                    "That was a lot of tries. Wait a few minutes and try again.");
        }
    }

    public boolean allow(String key, int max, Duration per) {
        Instant now = Instant.now();
        if (windows.size() > 10_000) {
            windows.values().removeIf(w -> w.ends().isBefore(now));
        }
        return windows.compute(key, (k, w) -> w == null || w.ends().isBefore(now)
                ? new Window(now.plus(per), 1)
                : new Window(w.ends(), w.used() + 1)).used() <= max;
    }

    public void forget(String key) {
        windows.remove(key);
    }
}
