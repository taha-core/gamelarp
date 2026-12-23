package com.gamelarp.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gamelarp.account.AppUserDetails;
import com.gamelarp.account.UserRepository;
import com.gamelarp.account.UserResponse;
import com.gamelarp.web.MessageResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.authentication.LockedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.csrf.CsrfException;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.stereotype.Component;

/** Spring Security's answers, as JSON the React app can show: {"message": "..."} or the user. */
@Component
public class JsonSecurityHandlers {

    private final ObjectMapper mapper;
    private final UserRepository users;

    public JsonSecurityHandlers(ObjectMapper mapper, UserRepository users) {
        this.mapper = mapper;
        this.users = users;
    }

    /** POST /api/auth/login succeeded: answer with the user. */
    void loginSuccess(HttpServletRequest request, HttpServletResponse response, Authentication auth) throws IOException {
        // Logging in replaces the CSRF token. Loading the new one here sends its cookie with this
        // response, so the app's next request already has it.
        CsrfToken token = (CsrfToken) request.getAttribute(CsrfToken.class.getName());
        if (token != null) {
            token.getToken();
        }
        AppUserDetails principal = (AppUserDetails) auth.getPrincipal();
        Object body = users.findById(principal.getId()).map(UserResponse::from).orElse(null);
        write(response, HttpStatus.OK, body);
    }

    void loginFailure(HttpServletRequest request, HttpServletResponse response, AuthenticationException e) throws IOException {
        switch (e) {
            case LoginProvider.CodeNeeded code -> write(response, HttpStatus.UNAUTHORIZED,
                    Map.of("message", code.getMessage(), "twoFactorRequired", true));
            case LockedException tooMany -> write(response, HttpStatus.TOO_MANY_REQUESTS, new MessageResponse(tooMany.getMessage()));
            case DisabledException suspended -> write(response, HttpStatus.FORBIDDEN, new MessageResponse(suspended.getMessage()));
            default -> write(response, HttpStatus.UNAUTHORIZED, new MessageResponse("Incorrect email or password."));
        }
    }

    void logoutSuccess(HttpServletRequest request, HttpServletResponse response, Authentication auth) throws IOException {
        write(response, HttpStatus.OK, new MessageResponse("Logged out."));
    }

    /** A request that needs a logged-in player came without one. */
    void notLoggedIn(HttpServletRequest request, HttpServletResponse response, AuthenticationException e) throws IOException {
        write(response, HttpStatus.UNAUTHORIZED, new MessageResponse("Please log in to continue."));
    }

    /** Mostly a missing or outdated CSRF token, e.g. a tab left open across a restart. */
    void accessDenied(HttpServletRequest request, HttpServletResponse response, AccessDeniedException e) throws IOException {
        // With a good token it is the role that is missing.
        boolean role = !(e instanceof CsrfException);
        write(response, HttpStatus.FORBIDDEN, new MessageResponse(role ? "Your account isn't allowed to do that."
                : "Your session expired. Refresh the page and try again."));
    }

    /** The database didn't answer, so nobody's login can be checked. */
    void unavailable(HttpServletResponse response) throws IOException {
        write(response, HttpStatus.INTERNAL_SERVER_ERROR, new MessageResponse("Something went wrong on the server. Please try again."));
    }

    private void write(HttpServletResponse response, HttpStatus status, Object body) throws IOException {
        response.setStatus(status.value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        response.setHeader("Cache-Control", "no-store");
        mapper.writeValue(response.getWriter(), body);
    }
}
