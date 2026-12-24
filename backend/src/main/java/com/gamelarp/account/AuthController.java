package com.gamelarp.account;

import com.gamelarp.feature.Features;
import com.gamelarp.notice.Mailer;
import com.gamelarp.web.RateLimit;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.time.Duration;
import java.util.Locale;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.csrf.DeferredCsrfToken;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * Registration and "who am I". Logging in (POST /api/auth/login) and out (POST /api/auth/logout)
 * are handled by Spring Security itself; see SecurityConfig.
 */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final AccountService accounts;
    private final Features features;
    private final Mailer mailer;
    private final RateLimit limits;

    public AuthController(UserRepository users, PasswordEncoder passwordEncoder, AccountService accounts, Features features, Mailer mailer,
                          RateLimit limits) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.accounts = accounts;
        this.features = features;
        this.mailer = mailer;
        this.limits = limits;
    }

    /** Whether someone is logged in. The response also sets the XSRF-TOKEN cookie. */
    @GetMapping("/me")
    public SessionResponse me(@AuthenticationPrincipal AppUserDetails me) {
        if (me == null) {
            return SessionResponse.ANONYMOUS;
        }
        return users.findById(me.getId())
                .map(user -> new SessionResponse(true, UserResponse.from(user)))
                .orElse(SessionResponse.ANONYMOUS);
    }

    public record Csrf(String token) {}

    /** The token for changes. Another website can't read it: SecurityConfig decides who may ask. */
    @GetMapping("/csrf")
    public Csrf csrf(HttpServletRequest request) {
        // As it is in the cookie; the CsrfToken a controller can ask for is a masked one.
        var token = (DeferredCsrfToken) request.getAttribute(DeferredCsrfToken.class.getName());
        return new Csrf(token.get().getToken());
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public UserResponse register(@Valid @RequestBody RegisterRequest request, HttpServletRequest http) {
        // Each one sends an email, and Gmail only lets us send so many a day.
        limits.checkAddress("register", http.getRemoteAddr(), 20, Duration.ofHours(1));
        String passwordProblem = PasswordPolicy.check(request.password());
        if (passwordProblem != null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, passwordProblem);
        }
        if (!request.password().equals(request.confirmPassword())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Passwords do not match.");
        }
        String email = request.email().toLowerCase(Locale.ROOT);
        if (accounts.usernameTaken(request.username(), 0)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "That username is already taken.");
        }
        if (users.existsByEmail(email)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with that email already exists.");
        }
        User user = users.add(request.username(), email, passwordEncoder.encode(request.password()));
        if (features.on("account") && mailer.on()) {
            accounts.sendVerification(user, null);
        }
        return UserResponse.from(user);
    }

    public record SessionResponse(boolean authenticated, UserResponse user) {
        static final SessionResponse ANONYMOUS = new SessionResponse(false, null);
    }
}
