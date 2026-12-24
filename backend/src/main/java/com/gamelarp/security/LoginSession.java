package com.gamelarp.security;

import com.gamelarp.account.AppUserDetails;
import com.gamelarp.account.AppUserDetailsService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.time.Instant;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;

/** The login of the browser that sent a request. */
@Component
public class LoginSession {
    private static final String BEGAN = LoginSession.class.getName() + ".began";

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

    /** Logs this browser in, after Steam or Discord said who it is. */
    public void begin(long userId, HttpServletRequest request, HttpServletResponse response) {
        renew(userId, request, response);
        request.getSession().setAttribute(BEGAN, Instant.now());
    }

    /** Whether Steam or Discord logged the current browser in just now. Stands in for a password when there is none. */
    public boolean fresh() {
        return RequestContextHolder.currentRequestAttributes().getAttribute(BEGAN, RequestAttributes.SCOPE_SESSION) instanceof Instant began
                && began.isAfter(Instant.now().minusSeconds(900));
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
