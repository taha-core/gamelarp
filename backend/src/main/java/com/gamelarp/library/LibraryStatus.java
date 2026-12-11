package com.gamelarp.library;

/** Where a game is in a player's backlog. Stored by name in library_entries.status. */
public enum LibraryStatus {
    CURRENTLY_PLAYING,
    COMPLETED,
    PLAN_TO_PLAY,
    ON_HOLD,
    DROPPED
}
