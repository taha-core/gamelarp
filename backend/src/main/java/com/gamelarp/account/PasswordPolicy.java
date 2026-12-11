package com.gamelarp.account;

import java.nio.charset.StandardCharsets;

/** What a valid password is. The register form shows the same rules as a checklist. */
public final class PasswordPolicy {

    public static final String RULES =
            "Password must be 8 to 72 characters and include an uppercase letter, a lowercase letter and a number.";

    private PasswordPolicy() {}

    /** Returns an error message, or null when the password is acceptable. */
    public static String check(String password) {
        if (password == null || password.length() < 8) {
            return RULES;
        }
        // BCrypt only reads the first 72 bytes; refuse longer passwords instead of silently cutting them.
        if (password.getBytes(StandardCharsets.UTF_8).length > 72) {
            return RULES;
        }
        boolean lower = password.chars().anyMatch(Character::isLowerCase);
        boolean upper = password.chars().anyMatch(Character::isUpperCase);
        boolean digit = password.chars().anyMatch(Character::isDigit);
        return lower && upper && digit ? null : RULES;
    }
}
