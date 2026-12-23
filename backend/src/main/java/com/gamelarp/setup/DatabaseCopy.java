package com.gamelarp.setup;

import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Moves GameLarp to another kind of database: every row, with its number, from MySQL to PostgreSQL.
 * Only reads the old one. The new one has to be empty, and gets everything or, if anything goes
 * wrong, nothing.
 */
final class DatabaseCopy {
    private static final Logger log = LoggerFactory.getLogger(DatabaseCopy.class);
    private static final int BATCH = 500;

    private DatabaseCopy() {}

    static void run(Connection from, Connection to) throws SQLException {
        List<String> tables = parentsFirst(to);
        for (String table : tables) {
            if (count(to, table) > 0) {
                log.info("Nothing copied: the new database has rows in {} already.", table);
                return;
            }
        }
        // One moment of the old database, even if somebody is still using it.
        from.setTransactionIsolation(Connection.TRANSACTION_REPEATABLE_READ);
        from.setAutoCommit(false);
        to.setAutoCommit(false);
        try {
            for (String table : tables) {
                long rows = copy(from, to, table);
                if (rows != count(from, table) || rows != count(to, table)) {
                    throw new SQLException("Not every row of " + table + " arrived");
                }
                if (rows > 0) {
                    log.info("Copied {}: {}", table, rows);
                }
            }
            to.commit();
        } catch (SQLException e) {
            to.rollback();
            throw e;
        } finally {
            from.rollback();
        }
    }

    private static long copy(Connection from, Connection to, String table) throws SQLException {
        List<String> columns = new ArrayList<>();
        boolean numbered = false;
        try (ResultSet found = to.getMetaData().getColumns(null, to.getSchema(), table, null)) {
            while (found.next()) {
                columns.add(found.getString("COLUMN_NAME"));
                numbered |= "YES".equals(found.getString("IS_AUTOINCREMENT"));
            }
        }
        String names = String.join(", ", columns);
        long rows = 0;
        try (var read = from.createStatement(); ResultSet row = read.executeQuery("SELECT " + names + " FROM " + table);
                PreparedStatement write = to.prepareStatement("INSERT INTO " + table + " (" + names + ") VALUES ("
                        + String.join(", ", Collections.nCopies(columns.size(), "?")) + ")")) {
            while (row.next()) {
                for (int i = 1; i <= columns.size(); i++) {
                    write.setObject(i, value(row, i));
                }
                write.addBatch();
                if (++rows % BATCH == 0) {
                    write.executeBatch();
                }
            }
            write.executeBatch();
        }
        if (numbered && rows > 0) {
            // The next new row gets the number after the highest one that was copied.
            try (var next = to.createStatement()) {
                next.execute("SELECT setval(pg_get_serial_sequence('" + table + "', 'id'), (SELECT MAX(id) FROM " + table + "))");
            }
        }
        return rows;
    }

    /** Days and times without a time zone, or the driver would move them by this computer's. */
    private static Object value(ResultSet row, int column) throws SQLException {
        return switch (row.getMetaData().getColumnType(column)) {
            case Types.DATE -> row.getObject(column, LocalDate.class);
            case Types.TIMESTAMP -> row.getObject(column, LocalDateTime.class);
            default -> row.getObject(column);
        };
    }

    /** All tables but Flyway's and the logins, each one after those its rows point to. */
    private static List<String> parentsFirst(Connection db) throws SQLException {
        DatabaseMetaData meta = db.getMetaData();
        Set<String> left = new HashSet<>();
        try (ResultSet found = meta.getTables(null, db.getSchema(), null, new String[] {"TABLE"})) {
            while (found.next()) {
                left.add(found.getString("TABLE_NAME"));
            }
        }
        left.remove(MigrationConfig.HISTORY);
        left.removeIf(table -> table.startsWith("spring_session"));
        List<String> ordered = new ArrayList<>();
        while (!left.isEmpty()) {
            List<String> ready = new ArrayList<>();
            for (String table : left) {
                boolean waits = false;
                try (ResultSet key = meta.getImportedKeys(null, db.getSchema(), table)) {
                    while (key.next()) {
                        String parent = key.getString("PKTABLE_NAME");
                        waits |= !parent.equals(table) && left.contains(parent);
                    }
                }
                if (!waits) {
                    ready.add(table);
                }
            }
            if (ready.isEmpty()) {
                throw new SQLException("These tables point at each other: " + left);
            }
            left.removeAll(ready);
            ordered.addAll(ready);
        }
        return ordered;
    }

    private static long count(Connection db, String table) throws SQLException {
        try (var query = db.createStatement(); ResultSet row = query.executeQuery("SELECT COUNT(*) FROM " + table)) {
            row.next();
            return row.getLong(1);
        }
    }
}
