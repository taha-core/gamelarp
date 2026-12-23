package com.gamelarp.security;

import com.gamelarp.account.AppUserDetails;
import com.gamelarp.account.AppUserDetailsService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.stereotype.Component;

/** The login of the browser that sent a request. */
@Component
public class LoginSession {
    private final HttpSessionSecurityContextRepository contexts = new HttpSessionSecurityContextRepository();
    private final AppUserDetailsService accounts;

    public LoginSession(AppUserDetailsService accounts) {
        this.accounts = accounts;
    }

    /** Keeps this browser logged in after a change that logged out all of them, under a new session id. */
    public void renew(long userId, HttpServletRequest request, HttpServletResponse response) {
        use(accounts.current(userId));
        contexts.saveContext(SecurityContextHolder.getContext(), request, response);
        request.changeSessionId();
    }

    void use(AppUserDetails me) {
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        if (me != null) {
            context.setAuthentication(UsernamePasswordAuthenticationToken.authenticated(me, null, me.getAuthorities()));
        }
        SecurityContextHolder.setContext(context);
    }

    public void end(HttpServletRequest request) {
        use(null);
        HttpSession session = request.getSession(false);
        if (session != null) {
            session.invalidate();
        }
    }
}
