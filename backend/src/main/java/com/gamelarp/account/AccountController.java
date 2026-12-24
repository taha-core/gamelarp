package com.gamelarp.account;

import com.gamelarp.feature.Feature;
import com.gamelarp.notice.Mailer;
import com.gamelarp.notice.Notifier;
import com.gamelarp.security.LoginSession;
import com.gamelarp.web.Secrets;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** The account page. Everything that could lock the owner out asks for the password again. */
@RestController
@Feature("account")
@RequestMapping("/api/me/account")
public class AccountController {
    private static final String PENDING = "two-factor-setup";

    /** Kept in the login session, encrypted, until a first code proves that the app has it. */
    private record Pending(String secret, Instant until) implements java.io.Serializable {}

    public record Account(UserResponse user, String pendingEmail, boolean password, boolean twoFactor, boolean twoFactorAvailable,
                          int recoveryCodesLeft, boolean mail) {}

    /** The password, and the code if two-factor login is on. */
    public record Proof(String password, String code) {}

    public record NewName(String password, String code,
                          @NotBlank(message = RegisterRequest.USERNAME) @Size(min = 3, max = 20, message = RegisterRequest.USERNAME)
                          @Pattern(regexp = "[A-Za-z0-9_]*", message = RegisterRequest.USERNAME) String username) {}

    public record NewEmail(String password, String code,
                           @NotBlank(message = RegisterRequest.EMAIL) @Size(max = 120, message = RegisterRequest.EMAIL) @Email(message = RegisterRequest.EMAIL)
                           @Pattern(regexp = "[^\\s@]+@[^\\s@]+\\.[^\\s@]+", message = RegisterRequest.EMAIL) String email) {}

    public record NewLogin(String code,
                           @NotBlank(message = RegisterRequest.EMAIL) @Size(max = 120, message = RegisterRequest.EMAIL) @Email(message = RegisterRequest.EMAIL)
                           @Pattern(regexp = "[^\\s@]+@[^\\s@]+\\.[^\\s@]+", message = RegisterRequest.EMAIL) String email,
                           String password, String confirmPassword) {}

    public record NewPassword(String current, String code, String password, String confirmPassword) {}

    public record Goodbye(String password, String code, String username, boolean keepPosts) {}

    public record Codes(List<String> recoveryCodes) {}

    private final AccountService accounts;
    private final UserRepository users;
    private final TwoFactor twoFactor;
    private final AccountExport export;
    private final LoginSession session;
    private final Notifier notifier;
    private final Mailer mailer;
    private final Secrets secrets;

    public AccountController(AccountService accounts, UserRepository users, TwoFactor twoFactor, AccountExport export,
                             LoginSession session, Notifier notifier, Mailer mailer, Secrets secrets) {
        this.secrets = secrets;
        this.accounts = accounts;
        this.users = users;
        this.twoFactor = twoFactor;
        this.export = export;
        this.session = session;
        this.notifier = notifier;
        this.mailer = mailer;
    }

    @GetMapping
    public Account account(@AuthenticationPrincipal AppUserDetails me) {
        User user = users.findById(me.getId()).orElseThrow();
        return new Account(UserResponse.from(user), accounts.pendingEmail(me.getId()), user.getPasswordHash() != null, user.getTotpEnabledAt() != null,
                twoFactor.available(), twoFactor.recoveryCodesLeft(me.getId()), mailer.on());
    }

    @PutMapping("/username")
    public Account rename(@Valid @RequestBody NewName change, @AuthenticationPrincipal AppUserDetails me) {
        accounts.rename(accounts.confirm(me.getId(), change.password(), change.code()), change.username());
        return account(me);
    }

    @PostMapping("/email")
    public Account changeEmail(@Valid @RequestBody NewEmail change, @AuthenticationPrincipal AppUserDetails me) {
        accounts.changeEmail(accounts.confirm(me.getId(), change.password(), change.code()), change.email());
        return account(me);
    }

    @PostMapping("/verify")
    public Account resend(@AuthenticationPrincipal AppUserDetails me) {
        User user = users.findById(me.getId()).orElseThrow();
        accounts.sendVerification(user, accounts.pendingEmail(me.getId()));
        return account(me);
    }

    @PostMapping("/password")
    public Account changePassword(@RequestBody NewPassword change, @AuthenticationPrincipal AppUserDetails me,
                                  HttpServletRequest request, HttpServletResponse response) {
        accounts.confirm(me.getId(), change.current(), change.code());
        accounts.changePassword(me.getId(), change.password() == null ? "" : change.password(), change.confirmPassword());
        session.renew(me.getId(), request, response);
        return account(me);
    }

    /** An email and a password for a player who only had Steam or Discord. */
    @PostMapping("/login")
    public Account addLogin(@Valid @RequestBody NewLogin login, @AuthenticationPrincipal AppUserDetails me) {
        accounts.addLogin(accounts.confirm(me.getId(), null, login.code()), login.email(), login.password() == null ? "" : login.password(), login.confirmPassword());
        return account(me);
    }

    /** Logs out every other browser. */
    @PostMapping("/sessions/end")
    public Account endSessions(@RequestBody Proof proof, @AuthenticationPrincipal AppUserDetails me,
                               HttpServletRequest request, HttpServletResponse response) {
        accounts.confirm(me.getId(), proof.password(), proof.code());
        accounts.endSessions(me.getId());
        session.renew(me.getId(), request, response);
        return account(me);
    }

    /** Starts or replaces the authenticator app. The old one works until the new one is confirmed. */
    @PostMapping("/two-factor/start")
    public TwoFactor.Setup startTwoFactor(@RequestBody Proof proof, @AuthenticationPrincipal AppUserDetails me, HttpSession http) {
        if (!twoFactor.available()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Two-factor login isn't set up on this server.");
        }
        User user = accounts.confirm(me.getId(), proof.password(), proof.code());
        String secret = TwoFactor.newSecret();
        http.setAttribute(PENDING, new Pending(secrets.encrypt(secret), Instant.now().plusSeconds(900)));
        return TwoFactor.setup(secret, user.getEmail() == null ? user.getUsername() : user.getEmail());
    }

    @PostMapping("/two-factor/confirm")
    public Codes confirmTwoFactor(@RequestBody Proof proof, @AuthenticationPrincipal AppUserDetails me, HttpSession http) {
        if (!(http.getAttribute(PENDING) instanceof Pending pending) || pending.until().isBefore(Instant.now())) {
            throw new ResponseStatusException(HttpStatus.GONE, "That took too long. Start again.");
        }
        String secret = secrets.decrypt(pending.secret()).orElseThrow();
        String code = proof.code() == null ? "" : proof.code().replaceAll("\\s", "");
        long step = TwoFactor.stepOf(secret, code, Instant.now())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "That code isn't right. Check that your phone's clock is, and try the next one."));
        http.removeAttribute(PENDING);
        List<String> codes = twoFactor.enable(me.getId(), secret, step);
        tell(me, "Two-factor login is on");
        return new Codes(codes);
    }

    @PostMapping("/two-factor/disable")
    public Account disableTwoFactor(@RequestBody Proof proof, @AuthenticationPrincipal AppUserDetails me) {
        accounts.confirm(me.getId(), proof.password(), proof.code());
        twoFactor.disable(me.getId());
        tell(me, "Two-factor login is off");
        return account(me);
    }

    @PostMapping("/recovery-codes")
    public Codes newCodes(@RequestBody Proof proof, @AuthenticationPrincipal AppUserDetails me) {
        if (accounts.confirm(me.getId(), proof.password(), proof.code()).getTotpEnabledAt() == null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Two-factor login is off.");
        }
        tell(me, "You made new recovery codes. The old ones no longer work");
        return new Codes(twoFactor.newRecoveryCodes(me.getId()));
    }

    @GetMapping("/export")
    public ResponseEntity<Map<String, Object>> export(@AuthenticationPrincipal AppUserDetails me) {
        return ResponseEntity.ok().header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"gamelarp-account.json\"")
                .header(HttpHeaders.CACHE_CONTROL, "no-store").body(export.of(me.getId()));
    }

    @PostMapping("/delete")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@RequestBody Goodbye goodbye, @AuthenticationPrincipal AppUserDetails me, HttpServletRequest request) {
        User user = accounts.confirm(me.getId(), goodbye.password(), goodbye.code());
        if (!user.getUsername().equals(goodbye.username())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Type your username exactly to confirm.");
        }
        accounts.delete(user, goodbye.keepPosts());
        session.end(request);
    }

    private void tell(AppUserDetails me, String text) {
        notifier.send(me.getId(), Notifier.ACCOUNT, "two-factor:" + UUID.randomUUID(), text, "/account?view=security");
    }
}
