package com.gamelarp.contact;

import com.gamelarp.web.MessageResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Saves contact form messages. There is deliberately no endpoint to read them back. */
@RestController
public class ContactController {

    private final ContactMessageRepository messages;

    public ContactController(ContactMessageRepository messages) {
        this.messages = messages;
    }

    @PostMapping("/api/contact")
    @ResponseStatus(HttpStatus.CREATED)
    public MessageResponse send(@Valid @RequestBody ContactRequest request) {
        messages.save(new ContactMessage(request));
        return new MessageResponse("Thanks for reaching out — your note was saved.");
    }
}
