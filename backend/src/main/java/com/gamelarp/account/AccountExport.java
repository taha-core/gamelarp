package com.gamelarp.account;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Everything stored about a player, for them to keep. Secrets (hashes, keys, tokens) are left out. */
@Component
public class AccountExport {
    /** Name in the file, then the query; ? is the player. New tables about players belong here. */
    private static final Map<String, String> PARTS = new LinkedHashMap<>();

    static {
        PARTS.put("account", "SELECT id, username, display_name, email, email_verified_at, role, totp_enabled_at AS two_factor_since, created_at FROM users WHERE id = ?");
        PARTS.put("former_usernames", "SELECT username, changed_at FROM username_history WHERE user_id = ?");
        PARTS.put("settings", "SELECT * FROM user_settings WHERE user_id = ?");
        PARTS.put("profile", "SELECT * FROM profiles WHERE user_id = ?");
        PARTS.put("pc", "SELECT * FROM hardware_profiles WHERE user_id = ?");
        PARTS.put("library", "SELECT * FROM library_entries WHERE user_id = ?");
        PARTS.put("marks", "SELECT * FROM game_marks WHERE user_id = ?");
        PARTS.put("playthroughs", "SELECT e.game_slug, x.* FROM playthroughs x JOIN library_entries e ON e.id = x.entry_id WHERE e.user_id = ?");
        PARTS.put("sessions", "SELECT e.game_slug, x.* FROM play_sessions x JOIN library_entries e ON e.id = x.entry_id WHERE e.user_id = ?");
        PARTS.put("history", "SELECT * FROM library_events WHERE user_id = ?");
        PARTS.put("collections", "SELECT id, name, description, visibility, created_at FROM collections WHERE user_id = ?");
        PARTS.put("collection_games", "SELECT g.* FROM collection_items g JOIN collections c ON c.id = g.collection_id WHERE c.user_id = ?");
        PARTS.put("tags", "SELECT t.name, g.game_slug FROM tags t LEFT JOIN game_tags g ON g.tag_id = t.id WHERE t.user_id = ?");
        PARTS.put("suggestion_answers", "SELECT game_slug, kind, created_at FROM pick_feedback WHERE user_id = ?");
        PARTS.put("reviews", "SELECT id, game_slug, author_name, rating, vibe, body, hours_played, contains_spoilers, is_published, created_at, updated_at FROM reviews WHERE user_id = ?");
        PARTS.put("threads", "SELECT id, game_slug, title, body, spoilers, state, created_at, updated_at FROM threads WHERE user_id = ?");
        PARTS.put("replies", "SELECT id, parent_type, parent_id, body, spoilers, state, created_at, updated_at FROM replies WHERE user_id = ?");
        PARTS.put("reactions", "SELECT target_type, target_id, liked FROM reactions WHERE user_id = ?");
        PARTS.put("listings", "SELECT * FROM listings WHERE user_id = ?");
        PARTS.put("following", "SELECT u.username, f.created_at FROM follows f JOIN users u ON u.id = f.followed_id WHERE f.follower_id = ?");
        PARTS.put("friends", "SELECT u.username, f.accepted_at FROM friendships f JOIN users u ON u.id = f.high_id WHERE f.low_id = ?");
        PARTS.put("friends_too", "SELECT u.username, f.accepted_at FROM friendships f JOIN users u ON u.id = f.low_id WHERE f.high_id = ?");
        PARTS.put("blocked_and_muted", "SELECT u.username, b.kind, b.created_at FROM player_blocks b JOIN users u ON u.id = b.other_id WHERE b.user_id = ?");
        PARTS.put("reports", "SELECT target_type, target_id, reason, details, state, created_at FROM reports WHERE reporter_id = ?");
        PARTS.put("notifications", "SELECT category, text, link, created_at, read_at FROM notifications WHERE user_id = ?");
        PARTS.put("points", "SELECT event_key, points, created_at, revoked_at FROM xp_events WHERE user_id = ?");
        PARTS.put("badges", "SELECT badge, earned_at, revoked_at FROM badges WHERE user_id = ?");
        PARTS.put("challenges", "SELECT challenge, joined_at, completed_at FROM challenge_entries WHERE user_id = ?");
        PARTS.put("achievements", "SELECT game_slug, source, name, unlocked_at FROM game_achievements WHERE user_id = ?");
        PARTS.put("connections", "SELECT provider, external_id, display_name, state, show_on_profile, auto_sync, last_success_at, created_at FROM connections WHERE user_id = ?");
        PARTS.put("price_alerts", "SELECT game_slug, kind, threshold, region, currency, muted, created_at FROM price_alerts WHERE user_id = ?");
    }

    private final JdbcClient db;

    public AccountExport(JdbcClient db) {
        this.db = db;
    }

    public Map<String, Object> of(long userId) {
        Map<String, Object> file = new LinkedHashMap<>();
        file.put("format", "gamelarp-account");
        file.put("version", 1);
        PARTS.forEach((name, sql) -> file.put(name, rows(sql, userId)));
        return file;
    }

    private List<Map<String, Object>> rows(String sql, long userId) {
        List<Map<String, Object>> rows = db.sql(sql).param(userId).query().listOfRows();
        rows.forEach(row -> row.keySet().removeIf(column -> column.equalsIgnoreCase("user_id")));
        return rows;
    }
}
