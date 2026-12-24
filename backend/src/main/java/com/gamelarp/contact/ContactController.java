package com.gamelarp.contact;

import com.gamelarp.notice.Mailer;
import com.gamelarp.web.MessageResponse;
import com.gamelarp.web.RateLimit;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Saves contact form messages and emails them to the team. There is deliberately no endpoint to read them back. */
@RestController
public class ContactController {
    static final int EMAILS_A_DAY = 50;

    private final JdbcClient db;
    private final Mailer mailer;
    private final RateLimit limits;
    private final String team;

    public ContactController(JdbcClient db, Mailer mailer, RateLimit limits, @Value("${gamelarp.mail.team}") String team) {
        this.db = db;
        this.mailer = mailer;
        this.limits = limits;
        this.team = team;
    }

    @PostMapping("/api/contact")
    @ResponseStatus(HttpStatus.CREATED)
    public MessageResponse send(@Valid @RequestBody ContactRequest request, HttpServletRequest http) {
        limits.checkAddress("contact", http.getRemoteAddr(), 5, Duration.ofHours(1));
        db.sql("INSERT INTO contact_messages (name, email, message) VALUES (?, ?, ?)")
                .params(request.name(), request.email(), request.message()).update();
        // A flood of messages must not use up what Gmail lets us send in a day: password resets need it too.
        // Counted in the table, because a server that slept has forgotten its own count.
        int today = db.sql("SELECT COUNT(*) FROM contact_messages WHERE created_at > ?")
                .param(LocalDateTime.now(ZoneOffset.UTC).minusDays(1)).query(Integer.class).single();
        if (today <= EMAILS_A_DAY) {
            mailer.send(team, request.email(), "GameLarp message from " + request.name().replaceAll("\\s+", " "),
                    request.message() + "\n\n" + request.name() + "\n" + request.email());
        }
        return new MessageResponse("Thanks for reaching out — your note was saved.");
    }
}
