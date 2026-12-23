package com.gamelarp.library;

/** Published after a player's library changed, so points and the feed can follow. */
public record LibraryChanged(long userId, String gameSlug) {}
