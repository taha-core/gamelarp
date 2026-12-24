package com.gamelarp.connect;

import com.gamelarp.web.Tokens;
import jakarta.servlet.http.HttpSession;
import java.io.Serializable;
import java.time.Instant;

/** A browser that is at a provider's login page now. userId is 0 when it wants to log in here, not connect an account. */
record Pending(String provider, String state, String verifier, long userId, String next, Instant until) implements Serializable {
    private static final String KEY = Connections.class.getName() + ".pending";

    static Pending start(HttpSession session, String provider, long userId, String next) {
        Pending pending = new Pending(provider, Tokens.random(), Tokens.random() + Tokens.random(), userId, next, Instant.now().plusSeconds(600));
        session.setAttribute(KEY, pending);
        return pending;
    }

    /** What this browser started, or null. Works once. */
    static Pending take(HttpSession session) {
        if (session == null) {
            return null;
        }
        Pending pending = (Pending) session.getAttribute(KEY);
        session.removeAttribute(KEY);
        return pending;
    }

    boolean fits(String provider, String state) {
        return this.provider.equals(provider) && until.isAfter(Instant.now()) && this.state.equals(state);
    }
}
