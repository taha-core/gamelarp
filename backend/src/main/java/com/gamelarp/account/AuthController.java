package com.gamelarp.account;

import jakarta.validation.Valid;
import java.util.Locale;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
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

    public AuthController(UserRepository users, PasswordEncoder passwordEncoder) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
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

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public UserResponse register(@Valid @RequestBody RegisterRequest request) {
        String passwordProblem = PasswordPolicy.check(request.password());
        if (passwordProblem != null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, passwordProblem);
        }
        if (!request.password().equals(request.confirmPassword())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Passwords do not match.");
        }
        String email = request.email().toLowerCase(Locale.ROOT);
        if (users.existsByUsernameIgnoreCase(request.username())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "That username is already taken.");
        }
        if (users.existsByEmail(email)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with that email already exists.");
        }
        User user = users.save(new User(request.username(), email, passwordEncoder.encode(request.password())));
        return UserResponse.from(user);
    }

    public record SessionResponse(boolean authenticated, UserResponse user) {
        static final SessionResponse ANONYMOUS = new SessionResponse(false, null);
    }
}
