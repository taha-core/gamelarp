package com.gamelarp.connect;

import java.net.URI;
import java.util.Map;

/** Somewhere a player has an account, and how to prove that it is theirs. */
public interface Provider {
    record Identity(String id, String name) {}

    /** STEAM, DISCORD or EPIC; also in the address of the return page, in small letters. */
    String name();

    /** Whether the keys it needs are in the configuration. */
    boolean configured();

    /** Whether it can log players in to GameLarp. */
    default boolean logsIn() {
        return false;
    }

    /** The provider's own login page. It sends the browser back to returnTo with the state. */
    URI loginPage(String returnTo, String state, String verifier);

    /** Checks with the provider what the browser brought back. */
    Identity confirm(Map<String, String> query, String returnTo, String verifier);
}
