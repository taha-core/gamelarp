package com.gamelarp.account;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** The JSON body of POST /api/auth/register. Messages match the register form. */
public record RegisterRequest(
        @NotBlank(message = USERNAME) @Size(min = 3, max = 20, message = USERNAME)
        @Pattern(regexp = "[A-Za-z0-9_]*", message = USERNAME)
        String username,

        @NotBlank(message = EMAIL) @Size(max = 120, message = EMAIL) @Email(message = EMAIL)
        @Pattern(regexp = "[^\\s@]+@[^\\s@]+\\.[^\\s@]+", message = EMAIL)
        String email,

        @NotNull(message = PasswordPolicy.RULES)
        String password,

        @NotNull(message = "Confirm your password.")
        String confirmPassword) {

    public static final String USERNAME = "Username must be 3 to 20 letters, numbers or underscores.";
    static final String EMAIL = "Enter a valid email address.";

    /** Usernames and emails ignore surrounding spaces. Passwords are taken exactly as typed. */
    public RegisterRequest {
        username = username == null ? null : username.trim();
        email = email == null ? null : email.trim();
    }
}
