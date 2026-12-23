package com.gamelarp.community;

/** A player just finished a game, today. Not sent for imports or for games finished earlier. */
public record GameCompleted(long userId, String gameSlug, long playthroughId, int run) {}
