package com.gamelarp.setup;

import java.sql.SQLException;
import java.util.Arrays;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationState;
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
    private static final String HISTORY = "flyway_schema_history";

    @Bean
    FlywayMigrationStrategy migrate() {
        return MigrationConfig::run;
    }

    public static void run(Flyway flyway) {
        JdbcTemplate jdbc = new JdbcTemplate(flyway.getConfiguration().getDataSource());
        // Flyway refuses a database that has tables but no history. Its own way to adopt one
        // (baseline) uses CREATE TABLE ... AS SELECT, which TiDB doesn't have. V1 leaves
        // existing tables alone, so an empty history is all an older GameLarp database needs.
        if (tableExists(jdbc, "users") && !tableExists(jdbc, HISTORY)) {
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

    private static boolean tableExists(JdbcTemplate jdbc, String table) {
        return Boolean.TRUE.equals(jdbc.execute((java.sql.Connection connection) -> {
            try (var found = connection.getMetaData().getTables(connection.getCatalog(), null, table, null)) {
                return found.next();
            } catch (SQLException e) {
                throw new IllegalStateException("Could not read the list of tables", e);
            }
        }));
    }
}
