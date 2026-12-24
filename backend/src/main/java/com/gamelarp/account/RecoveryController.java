package com.gamelarp.account;

import com.gamelarp.feature.Feature;
import com.gamelarp.notice.Mailer;
import com.gamelarp.web.MessageResponse;
import com.gamelarp.web.RateLimit;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** For players who can't log in, or followed a link from an email. */
@RestController
@Feature("account")
@RequestMapping("/api/auth")
public class RecoveryController {
    public record Forgot(String email) {}

    public record Reset(String token, String password, String confirmPassword) {}

    public record Verify(String token) {}

    private final AccountService accounts;
    private final Mailer mailer;
    private final RateLimit limits;

    public RecoveryController(AccountService accounts, Mailer mailer, RateLimit limits) {
        this.accounts = accounts;
        this.mailer = mailer;
        this.limits = limits;
    }

    /** The same answer, after the same time, whether or not the address has an account. */
    @PostMapping("/forgot")
    public MessageResponse forgot(@RequestBody Forgot request, HttpServletRequest http) {
        if (!mailer.on()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, AccountService.NO_MAIL);
        }
        limits.check("forgot:" + http.getRemoteAddr(), 20, Duration.ofHours(1));
        String email = request.email();
        if (email == null || !email.contains("@") || email.length() > 120) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, RegisterRequest.EMAIL);
        }
        Thread.startVirtualThread(() -> accounts.sendReset(email));
        mailer.giveTime();
        return new MessageResponse("If that address has an account, a link is on its way. It works for an hour.");
    }

    @PostMapping("/reset")
    public MessageResponse reset(@RequestBody Reset request, HttpServletRequest http) {
        limits.check("token:" + http.getRemoteAddr(), 30, Duration.ofHours(1));
        accounts.reset(request.token(), request.password(), request.confirmPassword());
        return new MessageResponse("Your password is changed. Log in with the new one.");
    }

    @PostMapping("/verify")
    public MessageResponse verify(@RequestBody Verify request, HttpServletRequest http) {
        limits.check("token:" + http.getRemoteAddr(), 30, Duration.ofHours(1));
        accounts.verify(request.token());
        return new MessageResponse("Your email address is confirmed.");
    }
}
