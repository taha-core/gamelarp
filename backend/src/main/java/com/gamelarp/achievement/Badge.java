package com.gamelarp.achievement;

import java.util.function.ToIntFunction;

/**
 * GameLarp's own achievements. Each counts something in the player's library and is earned at its
 * goal. A title is a name the player can wear on their profile once they have the badge.
 */
public enum Badge {
    FIRST_FINISH("first-finish", "First blood", "Finish a game", "Finisher", 1, f -> f.finished()),
    FIVE("five-finishes", "Warming up", "Finish 5 games", null, 5, f -> f.finished()),
    TEN("ten-finishes", "Backlog slayer", "Finish 10 games", "Backlog slayer", 10, f -> f.finished()),
    TWENTY_FIVE("twenty-five-finishes", "Touch grass", "Finish 25 games", "Grass avoider", 25, f -> f.finished()),
    TOURIST("three-genres", "Tourist", "Finish games from 3 different main genres", null, 3, f -> f.genres()),
    EVERYWHERE("every-genre", "Been everywhere", "Finish a game from each of the 8 main genres", "Well travelled", 8, f -> f.genres()),
    PAIN("pain-five", "Glutton for punishment", "Finish a game with pain level 5", "Glutton", 1, f -> f.hardest()),
    NUMB("pain-five-times-five", "Nothing hurts anymore", "Finish 5 games with pain level 5", "Unbreakable", 5, f -> f.hardest()),
    FULL("full-clear", "Every last thing", "Do everything there is in a game", "Completionist", 1, f -> f.full()),
    AGAIN("replay", "Once wasn't enough", "Finish a game a second time", null, 1, f -> f.replayed()),
    CRITIC("three-reviews", "Has opinions", "Review 3 games you played, with your account", "Critic", 3, f -> f.reviews()),
    CURATOR("collection-of-five", "Curator", "Put 5 games in one collection", null, 5, f -> f.biggestCollection()),
    STREAK("seven-days", "Every single day", "Log play time 7 days in a row", null, 7, f -> f.streak()),
    CHALLENGER("challenge", "Challenge accepted", "Beat a monthly challenge", "Challenger", 1, f -> f.challenges());

    /** What a badge is worth on top of what earned it. */
    static final int POINTS = 50;

    /** Counts from the player's library. genres: different genres among the finished games. */
    public record Facts(int finished, int genres, int hardest, int full, int replayed, int reviews, int biggestCollection,
                        int streak, int challenges) {}

    final String key;
    final String label;
    final String text;
    final String title;
    final int goal;
    private final ToIntFunction<Facts> count;

    Badge(String key, String label, String text, String title, int goal, ToIntFunction<Facts> count) {
        this.key = key;
        this.label = label;
        this.text = text;
        this.title = title;
        this.goal = goal;
        this.count = count;
    }

    int progress(Facts facts) {
        return Math.min(goal, count.applyAsInt(facts));
    }
}
