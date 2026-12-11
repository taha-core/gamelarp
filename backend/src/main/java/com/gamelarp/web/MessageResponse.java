package com.gamelarp.web;

/** The JSON body {"message": "..."} the API uses for confirmations and errors. */
public record MessageResponse(String message) {}
