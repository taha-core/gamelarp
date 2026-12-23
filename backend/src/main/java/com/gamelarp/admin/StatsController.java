package com.gamelarp.admin;

import com.gamelarp.feature.Feature;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Counts only, never who. Days are UTC days. */
@RestController
@Feature("admin")
public class StatsController {
    /** since: the first day this was measured, or null when it never was. Days before it aren't zero, they're unknown. */
    public record Series(int total, LocalDate since, List<Integer> days) {}

    public record Popular(String gameSlug, int saves) {}

    public record Stats(LocalDate from, LocalDate to, Map<String, Series> series, List<Popular> popular, Map<String, Integer> now) {}

    /** What is counted, and the column that says when. */
    private static final Map<String, String[]> TABLES = new LinkedHashMap<>();

    static {
        TABLES.put("players", new String[] {"users", "created_at"});
        TABLES.put("active", new String[] {"daily_active", "active_on"});
        TABLES.put("saves", new String[] {"library_entries", "added_at"});
        TABLES.put("reviews", new String[] {"reviews", "created_at"});
        TABLES.put("reports", new String[] {"reports", "created_at"});
        TABLES.put("catalog", new String[] {"audit_log", "created_at"});
    }

    private final JdbcClient db;

    public StatsController(JdbcClient db) {
        this.db = db;
    }

    @GetMapping("/api/admin/stats")
    public Stats stats(@RequestParam(defaultValue = "30") int days) {
        int length = Math.clamp(days, 7, 366);
        LocalDate to = LocalDate.now(ZoneOffset.UTC);
        LocalDate from = to.minusDays(length - 1L);
        Map<String, Series> series = new LinkedHashMap<>();
        TABLES.forEach((name, source) -> series.put(name, series(name, source[0], source[1], from, length)));
        List<Popular> popular = db.sql("SELECT game_slug, COUNT(*) AS saves FROM library_entries WHERE added_at >= ? AND removed_at IS NULL "
                + "GROUP BY game_slug ORDER BY saves DESC, game_slug LIMIT 10").param(from.atStartOfDay()).query(Popular.class).list();
        Map<String, Integer> now = new LinkedHashMap<>();
        now.put("players", count("users"));
        now.put("suspended", count("users WHERE suspended_at IS NOT NULL"));
        now.put("saves", count("library_entries WHERE removed_at IS NULL"));
        now.put("reviews", count("reviews WHERE is_published = TRUE"));
        now.put("openReports", count("reports WHERE state = 'OPEN'"));
        now.put("newMessages", count("contact_messages WHERE state = 'NEW'"));
        return new Stats(from, to, series, popular, now);
    }

    private Series series(String name, String table, String column, LocalDate from, int length) {
        String only = name.equals("catalog") ? " AND target_type = 'GAME'" : "";
        Map<LocalDate, Integer> perDay = new HashMap<>();
        db.sql("SELECT CAST(" + column + " AS DATE) AS on_day, COUNT(*) FROM " + table + " WHERE " + column + " >= ?" + only
                        + " GROUP BY CAST(" + column + " AS DATE)").param(from.atStartOfDay())
                .query((rs, n) -> perDay.put(rs.getObject(1, LocalDate.class), rs.getInt(2))).list();
        List<Integer> days = new ArrayList<>();
        int total = 0;
        for (int i = 0; i < length; i++) {
            int number = perDay.getOrDefault(from.plusDays(i), 0);
            days.add(number);
            total += number;
        }
        LocalDate since = db.sql("SELECT CAST(MIN(" + column + ") AS DATE) FROM " + table + " WHERE 1 = 1" + only)
                .query((rs, n) -> new LocalDate[] {rs.getObject(1, LocalDate.class)}).single()[0];
        return new Series(total, since, days);
    }

    private int count(String what) {
        return db.sql("SELECT COUNT(*) FROM " + what).query(Integer.class).single();
    }
}
