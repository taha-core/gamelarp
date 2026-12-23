package com.gamelarp.library;

/** Which numbers make up a game's lifetime total. */
public enum TimeSource {
    /** The player's own: time without a date plus their dated sessions. */
    MANUAL,
    /** What the connected account reports. Dated sessions are part of it, not added to it. */
    PROVIDER,
    /** Both added up, for a game played on two platforms. */
    BOTH
}
