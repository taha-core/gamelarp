package com.gamelarp.account;

import com.gamelarp.notice.Mailer;
import com.gamelarp.notice.Notifier;
import com.gamelarp.security.LoginSession;
import com.gamelarp.web.RateLimit;
import com.gamelarp.web.Tokens;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.Locale;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** Changes to an account: its name, email, password, and leaving. */
@Service
public class AccountService {
    private static final String RESET = "RESET";
    private static final String VERIFY = "VERIFY";
    private static final Duration RESET_LASTS = Duration.ofHours(1);
    private static final Duration VERIFY_LASTS = Duration.ofHours(24);
    static final String NO_MAIL = "This GameLarp doesn't send emails yet, so this can't be done here. Ask whoever runs the site.";
    private static final String NO_EMAIL = "Add an email and a password first.";
    static final String DEAD_LINK = "This link has run out or was already used. Ask for a new one.";

    private record Token(long id, long userId, String newEmail, Instant expiresAt) {}

    private final JdbcClient db;
    private final UserRepository users;
    private final PasswordEncoder passwords;
    private final Mailer mailer;
    private final Notifier notifier;
    private final RateLimit limits;
    private final TwoFactor twoFactor;
    private final LoginSession session;
    private final ApplicationEventPublisher events;
    private final String siteUrl;

    public AccountService(JdbcClient db, UserRepository users, PasswordEncoder passwords, Mailer mailer, Notifier notifier,
                          RateLimit limits, TwoFactor twoFactor, LoginSession session, ApplicationEventPublisher events,
                          @Value("${gamelarp.site-url}") String siteUrl) {
        this.db = db;
        this.users = users;
        this.passwords = passwords;
        this.mailer = mailer;
        this.notifier = notifier;
        this.limits = limits;
        this.twoFactor = twoFactor;
        this.session = session;
        this.events = events;
        this.siteUrl = siteUrl;
    }

    /**
     * Asks for the password again, and for a code when two-factor login is on. Players without a
     * password have to come fresh from Steam or Discord instead.
     */
    public User confirm(long userId, String password, String code) {
        User user = users.findById(userId).orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Please log in to continue."));
        limits.check("confirm:" + userId, 10, Duration.ofMinutes(15));
        if (user.getPasswordHash() == null) {
            if (!session.fresh()) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                        "Log out and come back with Steam or Discord first. After that you have 15 minutes for this.");
            }
        } else if (password == null || !passwords.matches(password, user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "That isn't your current password.");
        }
        if (user.getTotpEnabledAt() != null && !twoFactor.use(userId, code)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Enter a fresh code from your authenticator app, or a recovery code.");
        }
        limits.forget("confirm:" + userId);
        return user;
    }

    /** Free, and never used by anybody else: old names keep leading to the player who had them. */
    public boolean usernameTaken(String username, long except) {
        return db.sql("SELECT COUNT(*) FROM users WHERE LOWER(username) = LOWER(:name) AND id <> :id").param("name", username).param("id", except).query(Integer.class).single()
                + db.sql("SELECT COUNT(*) FROM username_history WHERE LOWER(username) = LOWER(:name) AND user_id <> :id").param("name", username).param("id", except).query(Integer.class).single() > 0;
    }

    @Transactional
    public void rename(User user, String username) {
        if (username.equals(user.getUsername())) {
            return;
        }
        if (usernameTaken(username, user.getId())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "That username is already taken.");
        }
        db.sql("DELETE FROM username_history WHERE user_id = ? AND LOWER(username) IN (LOWER(?), LOWER(?))")
                .params(user.getId(), username, user.getUsername()).update();
        if (!username.equalsIgnoreCase(user.getUsername())) {
            // A few names per account, because nobody else can have them afterwards.
            int kept = db.sql("SELECT COUNT(*) FROM username_history WHERE user_id = ?").param(user.getId()).query(Integer.class).single();
            if (kept >= 5) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "You have changed your username five times. That is the limit.");
            }
            db.sql("INSERT INTO username_history (username, user_id) VALUES (?, ?)").params(user.getUsername(), user.getId()).update();
        }
        db.sql("UPDATE users SET username = ? WHERE id = ?").params(username, user.getId()).update();
        notifier.send(user.getId(), Notifier.ACCOUNT, "name:" + UUID.randomUUID(), "Your username is now " + username, "/account");
    }

    /** From now on an email and a password work too. */
    @Transactional
    public void addLogin(User user, String typed, String password, String repeated) {
        checkNew(password, repeated);
        String email = typed.toLowerCase(Locale.ROOT);
        if (users.existsByEmail(email)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with that email already exists.");
        }
        if (db.sql("UPDATE users SET email = ?, password_hash = ? WHERE id = ? AND password_hash IS NULL")
                .params(email, passwords.encode(password), user.getId()).update() == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "You have a password already.");
        }
        if (mailer.on()) {
            sendVerification(users.findById(user.getId()).orElseThrow(), null);
        }
    }

    private static void checkNew(String password, String repeated) {
        String problem = PasswordPolicy.check(password);
        if (problem != null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, problem);
        }
        if (!password.equals(repeated)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Passwords do not match.");
        }
    }

    /** Raising session_version logs the account out everywhere; the caller logs this browser back in. */
    @Transactional
    public void changePassword(long userId, String password, String repeated) {
        checkNew(password, repeated);
        // A password alone logs nobody in; addLogin sets both.
        if (db.sql("UPDATE users SET password_hash = ? WHERE id = ? AND email IS NOT NULL").params(passwords.encode(password), userId).update() == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, NO_EMAIL);
        }
        db.sql("DELETE FROM account_tokens WHERE user_id = ? AND kind = ?").params(userId, RESET).update();
        endSessions(userId);
        notifier.send(userId, Notifier.ACCOUNT, "password:" + UUID.randomUUID(),
                "Your password was changed. If that wasn't you, reset it now", "/login?tab=forgot");
    }

    public void endSessions(long userId) {
        db.sql("UPDATE users SET session_version = session_version + 1 WHERE id = ?").param(userId).update();
    }

    /** Emails a reset link if the address has an account. Whoever asked can't see which it was. */
    @Transactional
    public void sendReset(String email) {
        users.findByEmail(email.trim().toLowerCase(Locale.ROOT)).ifPresent(user -> {
            if (limits.allow("reset:" + user.getId(), 3, Duration.ofHours(1))) {
                mailer.send(user.getEmail(), "Reset your GameLarp password", """
                        Hi %s,

                        Pick a new password here. The link works once, for an hour:
                        %s/reset?token=%s

                        If you didn't ask for this, ignore it. Your password stays as it is."""
                        .formatted(user.getUsername(), siteUrl, newToken(user.getId(), RESET, null, RESET_LASTS)));
            }
        });
    }

    @Transactional
    public void reset(String token, String password, String repeated) {
        Token reset = find(token, RESET);
        changePassword(reset.userId(), password, repeated);
        // The link arrived, so the address is theirs.
        db.sql("UPDATE users SET email_verified_at = COALESCE(email_verified_at, CURRENT_TIMESTAMP(6)) WHERE id = ?").param(reset.userId()).update();
    }

    /** Sends the link that proves an address: the account's own, or a new one that replaces it then. */
    @Transactional
    public void sendVerification(User user, String newEmail) {
        if (!mailer.on()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, NO_MAIL);
        }
        limits.check("verify:" + user.getId(), 5, Duration.ofHours(1));
        db.sql("DELETE FROM account_tokens WHERE user_id = ? AND kind = ?").params(user.getId(), VERIFY).update();
        mailer.send(newEmail == null ? user.getEmail() : newEmail, "Confirm your email for GameLarp", """
                Hi %s,

                Confirm this address here. The link works once, for 24 hours:
                %s/verify?token=%s

                If this wasn't you, ignore it and nothing changes.""".formatted(user.getUsername(), siteUrl,
                newToken(user.getId(), VERIFY, newEmail, VERIFY_LASTS)));
    }

    @Transactional
    public void changeEmail(User user, String typed) {
        String email = typed.toLowerCase(Locale.ROOT);
        if (user.getEmail() == null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, NO_EMAIL);
        }
        if (email.equals(user.getEmail())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "That is already your address.");
        }
        if (users.existsByEmail(email)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with that email already exists.");
        }
        sendVerification(user, email);
    }

    @Transactional
    public void verify(String token) {
        Token proof = find(token, VERIFY);
        User user = users.findById(proof.userId()).orElseThrow();
        if (proof.newEmail() == null) {
            db.sql("UPDATE users SET email_verified_at = CURRENT_TIMESTAMP(6) WHERE id = ?").param(user.getId()).update();
            return;
        }
        if (users.existsByEmail(proof.newEmail())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with that email already exists.");
        }
        db.sql("UPDATE users SET email = ?, email_verified_at = CURRENT_TIMESTAMP(6) WHERE id = ?").params(proof.newEmail(), user.getId()).update();
        db.sql("DELETE FROM account_tokens WHERE user_id = ? AND kind = ?").params(user.getId(), RESET).update();
        notifier.send(user.getId(), Notifier.ACCOUNT, "email:" + UUID.randomUUID(), "You now log in with " + proof.newEmail(), "/account");
        mailer.send(user.getEmail(), "Your GameLarp email was changed", """
                Hi %s,

                Your account now uses another email address, so this one no longer logs you in.
                If that wasn't you, write to us: %s/contact""".formatted(user.getUsername(), siteUrl));
    }

    /** The address waiting to be confirmed, or null. */
    public String pendingEmail(long userId) {
        return db.sql("SELECT new_email FROM account_tokens WHERE user_id = ? AND kind = ? AND used_at IS NULL AND new_email IS NOT NULL AND expires_at > ? ORDER BY id DESC LIMIT 1")
                .params(userId, VERIFY, LocalDateTime.now(java.time.ZoneOffset.UTC)).query(String.class).optional().orElse(null);
    }

    /**
     * Deletes the account and everything only this player could see. What they wrote for others
     * either goes as well, or stays without their name.
     */
    @Transactional
    public void delete(User user, boolean keepPosts) {
        long id = user.getId();
        requireAnotherAdmin(id);
        events.publishEvent(new AccountEvents.Closing(id));
        if (keepPosts) {
            db.sql("UPDATE reviews SET author_name = 'Deleted player' WHERE user_id = ?").param(id).update();
        } else {
            for (String type : new String[] {"REVIEW", "THREAD"}) {
                String table = type.equals("REVIEW") ? "reviews" : "threads";
                db.sql("DELETE FROM replies WHERE parent_type = '" + type + "' AND parent_id IN (SELECT id FROM " + table + " WHERE user_id = ?)").param(id).update();
                db.sql("DELETE FROM " + table + " WHERE user_id = ?").param(id).update();
            }
            db.sql("DELETE FROM replies WHERE user_id = ?").param(id).update();
        }
        db.sql("DELETE FROM users WHERE id = ?").param(id).update();
        mailer.send(user.getEmail(), "Your GameLarp account is deleted", "Hi %s,\n\nYour account and your library are gone, as you asked. Take care.".formatted(user.getUsername()));
    }

    /** Somebody has to be able to run the site. */
    public void requireAnotherAdmin(long userId) {
        // Locks the admins, so two of them can't leave at the same moment.
        var admins = db.sql("SELECT id FROM users WHERE role = 'ADMIN' AND suspended_at IS NULL FOR UPDATE").query(Long.class).list();
        if (admins.contains(userId) && admins.size() == 1) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This is the only administrator. Make somebody else one first.");
        }
    }

    private String newToken(long userId, String kind, String newEmail, Duration lasts) {
        String token = Tokens.random();
        db.sql("INSERT INTO account_tokens (user_id, kind, token_hash, new_email, expires_at) VALUES (?, ?, ?, ?, ?)")
                .params(userId, kind, Tokens.hash(token), newEmail, LocalDateTime.now(java.time.ZoneOffset.UTC).plus(lasts)).update();
        return token;
    }

    /** Finds a link's account and uses the link up, so it can't work twice. */
    private Token find(String token, String kind) {
        Token found = db.sql("SELECT id, user_id, new_email, expires_at FROM account_tokens WHERE token_hash = ? AND kind = ? AND used_at IS NULL")
                .params(Tokens.hash(token == null ? "" : token), kind).query(Token.class).optional()
                .filter(t -> t.expiresAt().isAfter(Instant.now()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.GONE, DEAD_LINK));
        if (db.sql("UPDATE account_tokens SET used_at = CURRENT_TIMESTAMP(6) WHERE id = ? AND used_at IS NULL").param(found.id()).update() == 0) {
            throw new ResponseStatusException(HttpStatus.GONE, DEAD_LINK);
        }
        return found;
    }
}
