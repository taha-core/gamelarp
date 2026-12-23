package com.gamelarp.setup;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.ResultSet;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/** Moving from MySQL (played by H2) to PostgreSQL. Needs a real one: see docs/gamelarp-expansion.md, "Server tests". */
@EnabledIfEnvironmentVariable(named = "TEST_DB_URL", matches = "jdbc:postgresql:.*")
class DatabaseCopyTest {
    private static final String SCHEMA = "copy_test";

    @Test
    void everyRowArrivesOnceAndNewOnesGetNewNumbers() throws Exception {
        var mysql = new DriverManagerDataSource("jdbc:h2:mem:copy;MODE=MySQL;DATABASE_TO_LOWER=TRUE;"
                + "CASE_INSENSITIVE_IDENTIFIERS=TRUE;DB_CLOSE_DELAY=-1;TIME ZONE=UTC", "sa", "");
        MigrationConfig.run(Flyway.configure().dataSource(mysql).locations("classpath:db/migration").load());
        JdbcTemplate old = new JdbcTemplate(mysql);
        old.update("INSERT INTO users (id, username, email, password_hash, created_at) VALUES (7, 'Ada', 'ada@example.com', '-', TIMESTAMP '2025-01-02 03:04:05.678901')");
        old.update("INSERT INTO library_entries (id, user_id, game_slug, status, notes) VALUES (3, 7, 'hades', 'COMPLETED', 'It''s \"fine\" 🎮')");
        old.update("INSERT INTO playthroughs (entry_id, run, completed, completed_on) VALUES (3, 1, TRUE, DATE '2025-02-03')");
        old.update("INSERT INTO game_marks (user_id, game_slug, favourite, owned) VALUES (7, 'hades', TRUE, NULL)");

        old.update("INSERT INTO spring_session VALUES ('a', 'b', 1, 1, 1, 1, 'ada@example.com')");

        var postgres = new DriverManagerDataSource(System.getenv("TEST_DB_URL"), System.getenv("TEST_DB_USERNAME"), System.getenv("TEST_DB_PASSWORD"));
        postgres.setSchema(SCHEMA);
        JdbcTemplate db = new JdbcTemplate(postgres);
        db.execute("DROP SCHEMA IF EXISTS " + SCHEMA + " CASCADE");
        MigrationConfig.run(Flyway.configure().dataSource(postgres).defaultSchema(SCHEMA).locations("classpath:db/postgresql").load());

        for (int start = 0; start < 2; start++) {
            try (var from = mysql.getConnection(); var to = postgres.getConnection()) {
                DatabaseCopy.run(from, to);
            }
        }

        for (String table : List.of("users", "library_entries", "playthroughs", "game_marks")) {
            assertThat(rows(db, table)).as(table).hasSize(1).isEqualTo(rows(old, table));
        }
        assertThat(rows(db, "spring_session")).as("logins stay behind").isEmpty();
        db.update("INSERT INTO users (username, email, password_hash) VALUES ('ben', 'ben@example.com', '-')");
        assertThat(db.queryForObject("SELECT id FROM users WHERE username = 'ben'", Long.class)).isEqualTo(8);
        db.execute("DROP SCHEMA " + SCHEMA + " CASCADE");
    }

    /** As each database writes it: Java's own dates would be moved by this computer's time zone. */
    private static List<List<String>> rows(JdbcTemplate db, String table) {
        List<String> columns = db.query("SELECT * FROM " + table + " WHERE 1 = 0", (ResultSet none) -> {
            List<String> names = new ArrayList<>();
            for (int i = 1; i <= none.getMetaData().getColumnCount(); i++) {
                names.add(none.getMetaData().getColumnName(i).toLowerCase(Locale.ROOT));
            }
            return names;
        });
        Collections.sort(columns);
        return db.query("SELECT " + columns.stream().map(c -> "CAST(" + c + " AS VARCHAR(2000))").collect(Collectors.joining(", ")) + " FROM " + table,
                (row, n) -> {
                    List<String> values = new ArrayList<>();
                    for (int i = 0; i < columns.size(); i++) {
                        String value = row.getString(i + 1);
                        values.add(columns.get(i) + "=" + ("TRUE".equals(value) || "FALSE".equals(value) ? value.toLowerCase(Locale.ROOT) : value));
                    }
                    return values;
                });
    }
}
