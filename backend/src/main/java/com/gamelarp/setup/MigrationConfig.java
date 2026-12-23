package com.gamelarp.setup;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.Arrays;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationState;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.flyway.FlywayMigrationStrategy;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Runs the files in src/main/resources/db/migration when the server starts. Every file can be run
 * again safely, so a start that was cut off halfway is picked up by the next one.
 */
@Configuration
public class MigrationConfig {
    static final String HISTORY = "flyway_schema_history";

    /** COPY_FROM, COPY_USERNAME and COPY_PASSWORD: an older database whose rows a new, empty one starts with. */
    @Bean
    FlywayMigrationStrategy migrate(@Value("${COPY_FROM:}") String copyFrom, @Value("${COPY_USERNAME:}") String username,
                                    @Value("${COPY_PASSWORD:}") String password) {
        return flyway -> {
            run(flyway);
            if (copyFrom.isBlank()) {
                return;
            }
            try (Connection from = DriverManager.getConnection(copyFrom, username, password);
                    Connection to = flyway.getConfiguration().getDataSource().getConnection()) {
                DatabaseCopy.run(from, to);
            } catch (SQLException e) {
                throw new IllegalStateException("The old database could not be copied, and the new one is still empty", e);
            }
        };
    }

    public static void run(Flyway flyway) {
        JdbcTemplate jdbc = new JdbcTemplate(flyway.getConfiguration().getDataSource());
        // Flyway refuses a database that has tables but no history. Its own way to adopt one
        // (baseline) uses CREATE TABLE ... AS SELECT, which TiDB doesn't have. V1 leaves
        // existing tables alone, so an empty history is all an older GameLarp database needs.
        String schema = flyway.getConfiguration().getDefaultSchema();
        if (tableExists(jdbc, schema, "users") && !tableExists(jdbc, schema, HISTORY)) {
            jdbc.execute("CREATE TABLE " + HISTORY + " ("
                    + "installed_rank INT NOT NULL, version VARCHAR(50), description VARCHAR(200) NOT NULL, "
                    + "type VARCHAR(20) NOT NULL, script VARCHAR(1000) NOT NULL, checksum INT, "
                    + "installed_by VARCHAR(100) NOT NULL, installed_on TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, "
                    + "execution_time INT NOT NULL, success BOOLEAN NOT NULL, PRIMARY KEY (installed_rank))");
        }
        boolean cutOff = Arrays.stream(flyway.info().all()).anyMatch(m -> m.getState() == MigrationState.FAILED);
        if (cutOff) {
            flyway.repair();
        }
        flyway.migrate();
    }

    /** Without a schema it looks in all of them. Supabase has a table called users of its own. */
    private static boolean tableExists(JdbcTemplate jdbc, String schema, String table) {
        return Boolean.TRUE.equals(jdbc.execute((Connection connection) -> {
            try (var found = connection.getMetaData().getTables(connection.getCatalog(), schema, table, null)) {
                return found.next();
            } catch (SQLException e) {
                throw new IllegalStateException("Could not read the list of tables", e);
            }
        }));
    }
}
