package com.gamelarp.community;

/** A player made a collection visible to somebody else. */
public record CollectionOpened(long userId, long collectionId, String visibility) {}
