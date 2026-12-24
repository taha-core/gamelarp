package com.gamelarp.web;

import java.time.Duration;
import java.time.Instant;
import java.util.Set;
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

    /** This computer. Behind a proxy that doesn't pass on who is asking, that would be everybody at once. */
    private static final Set<String> HERE = Set.of("127.0.0.1", "0:0:0:0:0:0:0:1", "::1");

    private final ConcurrentHashMap<String, Window> windows = new ConcurrentHashMap<>();

    public void check(String key, int max, Duration per) {
        if (!allow(key, max, per)) {
            throw tooMany();
        }
    }

    /** For what anybody can do without an account. */
    public void checkAddress(String what, String address, int max, Duration per) {
        if (!allowAddress(what, address, max, per)) {
            throw tooMany();
        }
    }

    public boolean allowAddress(String what, String address, int max, Duration per) {
        return HERE.contains(address) || allow(what + ":" + address, max, per);
    }

    private static ResponseStatusException tooMany() {
        return new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "That was a lot of tries. Wait a few minutes and try again.");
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
