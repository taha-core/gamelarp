package com.gamelarp.library;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

/** Games the player removed are left out of all of these. */
@Repository
public class LibraryRepository {
    private static final String SELECT = "SELECT id, user_id, game_slug, status, hours_played, notes, undated_minutes, provider_minutes, provider, "
            + "provider_synced_at, time_source, time_conflict, added_at, updated_at FROM library_entries WHERE user_id = ? AND removed_at IS NULL ";

    private final JdbcClient db;

    public LibraryRepository(JdbcClient db) {
        this.db = db;
    }

    /** A player's library, most recently added first. */
    List<LibraryEntry> all(long userId) {
        return db.sql(SELECT + "ORDER BY added_at DESC, id DESC").param(userId).query(LibraryEntry::new).list();
    }

    /** Locked until the change is saved, so two quick clicks are handled one after the other. */
    Optional<LibraryEntry> find(long userId, String slug) {
        return db.sql(SELECT + "AND game_slug = ? FOR UPDATE").params(userId, slug).query(LibraryEntry::new).optional();
    }

    boolean exists(long userId, String slug) {
        return db.sql("SELECT COUNT(*) FROM library_entries WHERE user_id = ? AND game_slug = ? AND removed_at IS NULL")
                .params(userId, slug).query(Integer.class).single() > 0;
    }

    /** Leaves a row that is still the same alone, with the time of its last real change. */
    void save(LibraryEntry entry) {
        List<Object> values = entry.values();
        if (values.equals(entry.saved)) {
            return;
        }
        entry.saved = values;
        entry.updatedAt = LocalDateTime.now(ZoneOffset.UTC);
        List<Object> params = new ArrayList<>(values);
        params.add(entry.updatedAt);
        if (entry.id != null) {
            params.add(entry.id);
            db.sql("UPDATE library_entries SET status = ?, hours_played = ?, notes = ?, undated_minutes = ?, provider_minutes = ?, provider = ?, "
                    + "provider_synced_at = ?, time_source = ?, time_conflict = ?, added_at = ?, updated_at = ? WHERE id = ?").params(params).update();
            return;
        }
        params.add(entry.userId);
        params.add(entry.gameSlug);
        var key = new GeneratedKeyHolder();
        db.sql("INSERT INTO library_entries (status, hours_played, notes, undated_minutes, provider_minutes, provider, provider_synced_at, "
                + "time_source, time_conflict, added_at, updated_at, user_id, game_slug) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
                .params(params).update(key, "id");
        entry.id = key.getKey().longValue();
    }
}
