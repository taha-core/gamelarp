package com.gamelarp.history;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.gamelarp.catalog.GameCatalog;
import com.gamelarp.web.Tokens;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A player's year, from what has a date: sessions and completions. Time without a date can't
 * belong to a year, so it is only mentioned as such.
 */
@Service
public class RecapService {
    public record GameTime(String gameSlug, int minutes) {}

    public record GenreTime(String genre, int minutes) {}

    public record Finished(String gameSlug, LocalDate day, boolean replay, boolean full) {}

    public record Longest(String gameSlug, LocalDate day, int minutes) {}

    public record Streak(int days, LocalDate from, LocalDate to) {}

    /** months: minutes for January to December. genres: a game counts for each of its genres. */
    public record Recap(int year, List<Integer> years, int minutes, int days, int games, List<Integer> months,
                        List<GameTime> topGames, List<GenreTime> topGenres, List<Finished> finished, Longest longest,
                        Streak streak, int undatedMinutes, int undatedFinished) {}

    /** The parts of a year a player can share. Notes are in none of them. */
    static final List<String> PARTS = List.of("name", "time", "games", "genres", "finished", "moments");
    private static final String KIND = "RECAP";

    public record Share(String token, int year, List<String> parts) {}

    private record Row(String gameSlug, LocalDate playedOn, int minutes) {}

    private final JdbcClient db;
    private final GameCatalog catalog;
    private final ObjectMapper mapper;

    public RecapService(JdbcClient db, GameCatalog catalog, ObjectMapper mapper) {
        this.db = db;
        this.catalog = catalog;
        this.mapper = mapper;
    }

    public Recap recap(long userId, int year) {
        List<Row> all = db.sql("SELECT e.game_slug, s.played_on, s.minutes FROM play_sessions s "
                        + "JOIN library_entries e ON e.id = s.entry_id WHERE e.user_id = ? AND e.removed_at IS NULL "
                        + "ORDER BY s.played_on, s.id")
                .param(userId).query(Row.class).list();
        List<Finished> allFinished = db.sql("SELECT e.game_slug, p.completed_on, p.run, p.kind FROM playthroughs p "
                        + "JOIN library_entries e ON e.id = p.entry_id WHERE e.user_id = ? AND e.removed_at IS NULL "
                        + "AND p.completed = TRUE ORDER BY p.completed_on, p.id")
                .param(userId).query((rs, n) -> new Finished(rs.getString(1), rs.getObject(2, LocalDate.class),
                        rs.getInt(3) > 1, "FULL".equals(rs.getString(4)))).list();

        Set<Integer> years = new TreeSet<>(Comparator.reverseOrder());
        all.forEach(row -> years.add(row.playedOn().getYear()));
        allFinished.stream().filter(f -> f.day() != null).forEach(f -> years.add(f.day().getYear()));

        List<Row> rows = all.stream().filter(row -> row.playedOn().getYear() == year).toList();
        List<Integer> months = new ArrayList<>(java.util.Collections.nCopies(12, 0));
        Map<String, Integer> byGame = new HashMap<>();
        Map<String, Integer> byGenre = new HashMap<>();
        TreeSet<LocalDate> days = new TreeSet<>();
        for (Row row : rows) {
            months.set(row.playedOn().getMonthValue() - 1, months.get(row.playedOn().getMonthValue() - 1) + row.minutes());
            byGame.merge(row.gameSlug(), row.minutes(), Integer::sum);
            catalog.genres(row.gameSlug()).forEach(genre -> byGenre.merge(genre, row.minutes(), Integer::sum));
            days.add(row.playedOn());
        }
        return new Recap(year, List.copyOf(years),
                rows.stream().mapToInt(Row::minutes).sum(), days.size(), byGame.size(), months,
                top(byGame, 5).stream().map(e -> new GameTime(e.getKey(), e.getValue())).toList(),
                top(byGenre, 4).stream().map(e -> new GenreTime(e.getKey(), e.getValue())).toList(),
                allFinished.stream().filter(f -> f.day() != null && f.day().getYear() == year).toList(),
                rows.stream().max(Comparator.comparingInt(Row::minutes))
                        .map(row -> new Longest(row.gameSlug(), row.playedOn(), row.minutes())).orElse(null),
                longestStreak(days),
                db.sql("SELECT COALESCE(SUM(undated_minutes), 0) FROM library_entries WHERE user_id = ? AND removed_at IS NULL")
                        .param(userId).query(Integer.class).single(),
                (int) allFinished.stream().filter(f -> f.day() == null).count());
    }

    private static List<Map.Entry<String, Integer>> top(Map<String, Integer> minutes, int count) {
        return minutes.entrySet().stream()
                .sorted(Map.Entry.<String, Integer>comparingByValue().reversed().thenComparing(Map.Entry.comparingByKey()))
                .limit(count).toList();
    }

    /** The most days in a row with a session, or null without any. */
    static Streak longestStreak(TreeSet<LocalDate> days) {
        Streak best = null;
        LocalDate from = null;
        LocalDate last = null;
        int length = 0;
        for (LocalDate day : days) {
            boolean next = last != null && last.plusDays(1).equals(day);
            from = next ? from : day;
            length = next ? length + 1 : 1;
            last = day;
            if (best == null || length > best.days()) {
                best = new Streak(length, from, day);
            }
        }
        return best;
    }

    // --- Sharing ---------------------------------------------------------------------------------

    /** What a visitor of the link gets: only the parts that were picked. */
    public ObjectNode preview(long userId, int year, List<String> parts) {
        ObjectNode recap = mapper.valueToTree(recap(userId, year));
        ObjectNode page = mapper.createObjectNode().put("year", year);
        for (String part : PARTS) {
            if (!parts.contains(part)) {
                continue;
            }
            switch (part) {
                case "name" -> page.put("name", db.sql("SELECT COALESCE(display_name, username) FROM users WHERE id = ?")
                        .param(userId).query(String.class).single());
                case "time" -> List.of("minutes", "days", "months").forEach(key -> page.set(key, recap.get(key)));
                case "games" -> page.set("topGames", recap.get("topGames"));
                case "genres" -> page.set("topGenres", recap.get("topGenres"));
                case "finished" -> page.set("finished", recap.get("finished"));
                default -> List.of("longest", "streak").forEach(key -> page.set(key, recap.get(key)));
            }
        }
        return page;
    }

    /** Stores a fixed copy: what happens in the library later doesn't show up in it. */
    @Transactional
    public Share share(long userId, int year, List<String> parts) {
        unshare(userId);
        ObjectNode page = preview(userId, year, parts);
        page.set("parts", mapper.valueToTree(PARTS.stream().filter(parts::contains).toList()));
        String token = Tokens.random();
        try {
            db.sql("INSERT INTO shared_pages (user_id, kind, token, content) VALUES (?, ?, ?, ?)")
                    .params(userId, KIND, token, mapper.writeValueAsString(page)).update();
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
        return shared(userId);
    }

    public Share shared(long userId) {
        return db.sql("SELECT token, content FROM shared_pages WHERE user_id = ? AND kind = ?").params(userId, KIND)
                .query((rs, n) -> {
                    try {
                        var page = mapper.readTree(rs.getString(2));
                        return new Share(rs.getString(1), page.path("year").asInt(),
                                List.of(mapper.treeToValue(page.path("parts"), String[].class)));
                    } catch (JsonProcessingException e) {
                        throw new IllegalStateException(e);
                    }
                }).optional().orElse(null);
    }

    public void unshare(long userId) {
        db.sql("DELETE FROM shared_pages WHERE user_id = ? AND kind = ?").params(userId, KIND).update();
    }
}
