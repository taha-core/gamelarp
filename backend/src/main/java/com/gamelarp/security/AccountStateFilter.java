package com.gamelarp.security;

import com.gamelarp.account.AppUserDetails;
import com.gamelarp.account.AppUserDetailsService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.TransactionException;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * A login keeps a copy of the account from when it began. This compares the two on every API call, so
 * a changed password, a suspension, a new role or a deleted account counts at once.
 */
class AccountStateFilter extends OncePerRequestFilter {
    private final AppUserDetailsService accounts;
    private final LoginSession session;
    private final JsonSecurityHandlers handlers;
    private final JdbcClient db;
    private final Set<Long> seenToday = ConcurrentHashMap.newKeySet();
    private volatile LocalDate today = LocalDate.MIN;

    AccountStateFilter(AppUserDetailsService accounts, LoginSession session, JsonSecurityHandlers handlers, JdbcClient db) {
        this.accounts = accounts;
        this.session = session;
        this.handlers = handlers;
        this.db = db;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (request.getRequestURI().startsWith("/api/") && !checked(request, response)) {
            return;
        }
        chain.doFilter(request, response);
    }

    /** False when the database is away, which has been answered then. */
    private boolean checked(HttpServletRequest request, HttpServletResponse response) throws IOException {
        try {
            Authentication login = SecurityContextHolder.getContext().getAuthentication();
            if (login != null && login.getPrincipal() instanceof AppUserDetails me) {
                AppUserDetails now = accounts.current(me.getId());
                if (now == null || now.getSuspended() != null || now.getSessionVersion() != me.getSessionVersion()) {
                    session.end(request);
                } else {
                    if (!now.getRole().equals(me.getRole())) {
                        session.use(now);
                    }
                    countAsActive(me.getId());
                }
            }
            return true;
        } catch (DataAccessException | TransactionException e) {
            logger.error("Could not check an account", e);
            handlers.unavailable(response);
            return false;
        }
    }

    private void countAsActive(long userId) {
        LocalDate day = LocalDate.now(ZoneOffset.UTC);
        if (!day.equals(today)) {
            seenToday.clear();
            today = day;
        }
        if (seenToday.add(userId)) {
            try {
                db.sql("INSERT INTO daily_active (active_on, user_id) SELECT :day, u.id FROM users u WHERE u.id = :id "
                                + "AND NOT EXISTS (SELECT 1 FROM daily_active d WHERE d.active_on = :day AND d.user_id = :id)")
                        .param("day", day).param("id", userId).update();
            } catch (DuplicateKeyException e) {
                // Another copy of the server counted them at the same moment.
            }
        }
    }
}
