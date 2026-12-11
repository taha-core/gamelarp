package com.gamelarp.contact;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** The JSON body of POST /api/contact. Messages match the ones the contact form shows. */
public record ContactRequest(
        @NotBlank(message = NAME) @Size(max = 100, message = NAME)
        String name,

        @NotBlank(message = EMAIL) @Size(max = 200, message = EMAIL) @Email(message = EMAIL)
        @Pattern(regexp = "[^\\s@]+@[^\\s@]+\\.[^\\s@]+", message = EMAIL)
        String email,

        @NotNull(message = MESSAGE) @Size(min = 5, max = 4000, message = MESSAGE)
        String message) {

    static final String NAME = "Enter your name (1–100 characters).";
    static final String EMAIL = "Enter a valid email address.";
    static final String MESSAGE = "Write a message of at least 5 characters (max 4000).";

    /** Surrounding spaces don't count towards the length limits and aren't stored. */
    public ContactRequest {
        name = name == null ? null : name.trim();
        email = email == null ? null : email.trim();
        message = message == null ? null : message.trim();
    }
}
