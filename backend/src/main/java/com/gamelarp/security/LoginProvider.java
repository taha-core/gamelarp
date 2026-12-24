package com.gamelarp.security;

import com.gamelarp.account.AppUserDetails;
import com.gamelarp.account.AppUserDetailsService;
import com.gamelarp.account.TwoFactor;
import com.gamelarp.web.RateLimit;
import java.time.Duration;
import java.util.Locale;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.authentication.LockedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.crypto.password.PasswordEncoder;

/**
 * Logging in: the password first, and only for the right one does the answer say more, such as
 * that the account is suspended or needs a code.
 */
class LoginProvider extends DaoAuthenticationProvider {
    /** What the login form sent besides email and password. */
    record Details(String code, String address) {}

    static class CodeNeeded extends AuthenticationException {
        CodeNeeded(String message) {
            super(message);
        }
    }

    private static final Duration WINDOW = Duration.ofMinutes(15);

    private final TwoFactor twoFactor;
    private final RateLimit limits;

    LoginProvider(AppUserDetailsService accounts, PasswordEncoder passwords, TwoFactor twoFactor, RateLimit limits) {
        super(accounts);
        setPasswordEncoder(passwords);
        this.twoFactor = twoFactor;
        this.limits = limits;
    }

    @Override
    public Authentication authenticate(Authentication login) throws AuthenticationException {
        String address = login.getDetails() instanceof Details details ? details.address() : "";
        String email = login.getName().trim().toLowerCase(Locale.ROOT);
        String key = "login:" + email + "|" + address;
        // Fewer tries from one place than in total, so a stranger can't easily lock a player out. The first
        // one stops a list of addresses with one password each.
        if (!limits.allowAddress("logins", address, 100, WINDOW) || !limits.allow(key, 10, WINDOW) || !limits.allow("login:" + email, 50, WINDOW)) {
            throw new LockedException("Too many tries. Wait 15 minutes, or reset your password.");
        }
        Authentication done = super.authenticate(login);
        // The code and the address have done their job, and a login is kept in the database.
        // Not null: Spring would put them back.
        ((AbstractAuthenticationToken) done).setDetails("");
        limits.forget(key);
        limits.forget("login:" + email);
        return done;
    }

    @Override
    protected void additionalAuthenticationChecks(UserDetails user, UsernamePasswordAuthenticationToken login) {
        if (user.getPassword() == null) {
            throw new BadCredentialsException("No password");
        }
        super.additionalAuthenticationChecks(user, login);
        AppUserDetails account = (AppUserDetails) user;
        if (account.getSuspended() != null) {
            throw new DisabledException("This account is suspended." + (account.getSuspended().isEmpty() ? "" : " Reason: " + account.getSuspended()));
        }
        if (account.isTwoFactor()) {
            String code = login.getDetails() instanceof Details details ? details.code() : null;
            if (code == null || code.isBlank()) {
                throw new CodeNeeded("Enter the code from your authenticator app.");
            }
            if (!twoFactor.use(account.getId(), code)) {
                throw new CodeNeeded("That code isn't right, or was used already. Try the next one.");
            }
        }
    }
}
