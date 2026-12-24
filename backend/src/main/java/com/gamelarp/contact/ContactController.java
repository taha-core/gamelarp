package com.gamelarp.contact;

import com.gamelarp.notice.Mailer;
import com.gamelarp.web.MessageResponse;
import com.gamelarp.web.RateLimit;
import jakarta.validation.Valid;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Saves contact form messages and emails them to the team. There is deliberately no endpoint to read them back. */
@RestController
public class ContactController {

    private final ContactMessageRepository messages;
    private final Mailer mailer;
    private final RateLimit limits;
    private final String team;

    public ContactController(ContactMessageRepository messages, Mailer mailer, RateLimit limits, @Value("${gamelarp.mail.team}") String team) {
        this.messages = messages;
        this.mailer = mailer;
        this.limits = limits;
        this.team = team;
    }

    @PostMapping("/api/contact")
    @ResponseStatus(HttpStatus.CREATED)
    public MessageResponse send(@Valid @RequestBody ContactRequest request) {
        messages.save(new ContactMessage(request));
        // A flood of messages must not use up what Gmail lets us send in a day: password resets need it too.
        if (limits.allow("contact-mail", 50, Duration.ofDays(1))) {
            mailer.send(team, request.email(), "GameLarp message from " + request.name().replaceAll("\\s+", " "),
                    request.message() + "\n\n" + request.name() + "\n" + request.email());
        }
        return new MessageResponse("Thanks for reaching out — your note was saved.");
    }
}
