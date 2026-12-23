package com.gamelarp;

import static org.assertj.core.api.Assertions.assertThat;

import com.gamelarp.setup.MigrationConfig;
import java.util.List;
import java.util.Map;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;

/** A database from before versioned migrations, with players in it, is upgraded without losing anything. */
class MigrationUpgradeTest {
    private static final Map<String, String> OLD_COLUMNS = Map.of(
            "users", "id, username, email, password_hash, created_at",
            "library_entries", "id, user_id, game_slug, status, hours_played, notes, added_at, updated_at",
            "reviews", "id, game_slug, author_name, rating, vibe, hours_played, body, contains_spoilers, is_published, created_at",
            "contact_messages", "id, name, email, message, created_at");

    @Test
    void anOldDatabaseKeepsEveryRow() throws Exception {
        var source = new DriverManagerDataSource("jdbc:h2:mem:upgrade;MODE=MySQL;DATABASE_TO_LOWER=TRUE;"
                + "CASE_INSENSITIVE_IDENTIFIERS=TRUE;DB_CLOSE_DELAY=-1;TIME ZONE=UTC", "sa", "");
        JdbcTemplate db = new JdbcTemplate(source);
        // The same statements the old server ran on every start.
        var old = new ResourceDatabasePopulator(false, false, "UTF-8", new ClassPathResource("db/migration/V1__baseline.sql"));
        old.execute(source);
        db.update("INSERT INTO users VALUES (7, 'legacy', 'legacy@example.com', '{bcrypt}$2a$10$abc', TIMESTAMP '2025-01-02 03:04:05')");
        db.update("INSERT INTO library_entries VALUES (3, 7, 'hades', 'COMPLETED', 40, 'Note', TIMESTAMP '2025-02-02 00:00:00', TIMESTAMP '2025-02-03 00:00:00')");
        db.update("INSERT INTO library_entries VALUES (4, 7, 'stray', 'ON_HOLD', 0, NULL, TIMESTAMP '2025-02-04 00:00:00', TIMESTAMP '2025-02-04 00:00:00')");
        db.update("INSERT INTO reviews VALUES (9, 'hades', 'legacy', 5, '🔥 Peak', NULL, 'A review from before accounts', TRUE, FALSE, TIMESTAMP '2025-03-01 00:00:00')");
        db.update("INSERT INTO contact_messages VALUES (2, 'Guest', 'guest@example.com', 'Hello there', TIMESTAMP '2025-03-02 00:00:00')");
        Map<String, List<Map<String, Object>>> before = read(db);

        migrate(source);
        // The next start finds nothing to do.
        migrate(source);

        assertThat(read(db)).isEqualTo(before);
        assertThat(db.queryForMap("SELECT run, completed, kind, completed_on, source FROM playthroughs WHERE entry_id = 3"))
                .containsEntry("completed", true).containsEntry("completed_on", null).containsEntry("source", "LEGACY");
        assertThat(db.queryForObject("SELECT COUNT(*) FROM playthroughs", Integer.class)).isEqualTo(1);
        assertThat(db.queryForObject("SELECT undated_minutes FROM library_entries WHERE id = 3", Integer.class)).isEqualTo(2400);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM play_sessions", Integer.class)).as("no hours on the upgrade day").isZero();
        assertThat(db.queryForObject("SELECT user_id FROM reviews WHERE id = 9", Long.class)).as("a matching name proves nothing").isNull();
        assertThat(db.queryForMap("SELECT role, email_verified_at FROM users WHERE id = 7")).containsEntry("role", "PLAYER");
    }

    private static Map<String, List<Map<String, Object>>> read(JdbcTemplate db) {
        return new java.util.TreeMap<>(OLD_COLUMNS).entrySet().stream().collect(java.util.stream.Collectors.toMap(
                Map.Entry::getKey, t -> db.queryForList("SELECT " + t.getValue() + " FROM " + t.getKey() + " ORDER BY id")));
    }

    private static void migrate(DriverManagerDataSource source) {
        MigrationConfig.run(Flyway.configure().dataSource(source).locations("classpath:db/migration").load());
    }
}
