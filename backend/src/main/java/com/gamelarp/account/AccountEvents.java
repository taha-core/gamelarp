package com.gamelarp.account;

/** What other parts of the site need to know about an account. */
public final class AccountEvents {
    private AccountEvents() {}

    /** The account is about to be deleted; everything that depends on it is still there. */
    public record Closing(long userId) {}
}
