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
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * A login lives in the server's memory, the account in the database. This compares the two on every
 * API call, so a changed password, a suspension, a new role or a deleted account counts at once.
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
        Authentication login = SecurityContextHolder.getContext().getAuthentication();
        if (login != null && login.getPrincipal() instanceof AppUserDetails me && request.getRequestURI().startsWith("/api/")) {
            try {
                AppUserDetails now = accounts.current(me.getId());
                if (now == null || now.getSuspended() != null || now.getSessionVersion() != me.getSessionVersion()) {
                    session.end(request);
                } else {
                    if (!now.getRole().equals(me.getRole())) {
                        session.use(now);
                    }
                    countAsActive(me.getId());
                }
            } catch (DataAccessException e) {
                logger.error("Could not check an account", e);
                handlers.unavailable(response);
                return;
            }
        }
        chain.doFilter(request, response);
    }

    private void countAsActive(long userId) {
        LocalDate day = LocalDate.now(ZoneOffset.UTC);
        if (!day.equals(today)) {
            seenToday.clear();
            today = day;
        }
        if (seenToday.add(userId)) {
            db.sql("INSERT INTO daily_active (active_on, user_id) SELECT :day, u.id FROM users u WHERE u.id = :id "
                            + "AND NOT EXISTS (SELECT 1 FROM daily_active d WHERE d.active_on = :day AND d.user_id = :id)")
                    .param("day", day).param("id", userId).update();
        }
    }
}
