package com.gamelarp.achievement;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.Collection;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The same three every month. A game counts when it was finished between the day the player joined
 * and the end of the month.
 */
enum Challenge {
    SHORT("short", "Weekend trip", "Finish a game of 10 hours or less", 1) {
        @Override
        int progress(Collection<JsonNode> finished) {
            return (int) finished.stream().filter(game -> hours(game) <= 10).count();
        }
    },
    HARD("hard", "Asking for it", "Finish a game with pain level 4 or 5", 1) {
        @Override
        int progress(Collection<JsonNode> finished) {
            return (int) finished.stream().filter(game -> game.path("pain").asInt() >= 4).count();
        }
    },
    MIXED("mixed", "Mixed bag", "Finish games from 3 different main genres", 3) {
        @Override
        int progress(Collection<JsonNode> finished) {
            return genres(finished);
        }
    };

    static final int POINTS = 75;
    private static final Pattern NUMBER = Pattern.compile("\\d+");

    final String key;
    final String label;
    final String text;
    final int goal;

    Challenge(String key, String label, String text, int goal) {
        this.key = key;
        this.label = label;
        this.text = text;
        this.goal = goal;
    }

    abstract int progress(Collection<JsonNode> finished);

    /** Going by the first genre of each: one game with three labels isn't three genres. */
    static int genres(Collection<JsonNode> games) {
        return (int) games.stream().map(game -> game.at("/genres/0").asText()).distinct().count();
    }

    /** "~60h" and "8-10h" by their first number; a game without one is never short. */
    private static int hours(JsonNode game) {
        Matcher number = NUMBER.matcher(game.path("timeSink").asText());
        return number.find() ? Integer.parseInt(number.group()) : Integer.MAX_VALUE;
    }

    String keyIn(YearMonth month) {
        return month + ":" + key;
    }

    /** A challenge of one month, from its stored key "2026-12:short". */
    record InMonth(Challenge challenge, YearMonth month) {
        static InMonth of(String stored) {
            String[] parts = stored.split(":", 2);
            try {
                for (Challenge challenge : values()) {
                    if (parts.length == 2 && challenge.key.equals(parts[1])) {
                        return new InMonth(challenge, YearMonth.parse(parts[0]));
                    }
                }
            } catch (DateTimeParseException unknown) {
                // Falls through.
            }
            return null;
        }

        LocalDate end() {
            return month.atEndOfMonth();
        }
    }
}
