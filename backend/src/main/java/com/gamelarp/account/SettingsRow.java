package com.gamelarp.account;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Makes sure a player has a row in user_settings and profiles; both start with everything private. */
@Component
public class SettingsRow {
    private final JdbcClient db;

    public SettingsRow(JdbcClient db) {
        this.db = db;
    }

    @Transactional
    public void ensure(long userId) {
        for (String table : new String[] {"user_settings", "profiles"}) {
            db.sql("INSERT INTO " + table + " (user_id) SELECT u.id FROM users u WHERE u.id = ? "
                    + "AND NOT EXISTS (SELECT 1 FROM " + table + " t WHERE t.user_id = u.id)").param(userId).update();
        }
    }
}
