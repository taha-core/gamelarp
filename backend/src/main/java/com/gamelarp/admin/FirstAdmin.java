package com.gamelarp.admin;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Makes the first administrator out of an account that already exists: register on the site, start
 * the server once with gamelarp.first-admin=&lt;username&gt;, done. It never makes an account or
 * sets a password, and does nothing once there is an administrator; the rest happens on the site.
 */
@Component
class FirstAdmin implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(FirstAdmin.class);

    private final JdbcClient db;
    private final Audit audit;
    private final String username;

    FirstAdmin(JdbcClient db, Audit audit, @Value("${gamelarp.first-admin}") String username) {
        this.db = db;
        this.audit = audit;
        this.username = username.strip();
    }

    @Override
    public void run(ApplicationArguments args) {
        promote(username);
    }

    void promote(String name) {
        if (name.isEmpty()) {
            return;
        }
        if (db.sql("SELECT COUNT(*) FROM users WHERE role = 'ADMIN'").query(Integer.class).single() > 0) {
            log.info("There is an administrator already, so gamelarp.first-admin is ignored");
            return;
        }
        Long id = db.sql("SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND suspended_at IS NULL").param(name).query(Long.class).optional()
                .orElse(null);
        if (id == null) {
            log.warn("gamelarp.first-admin: there is no account called {}. Register it on the site first", name);
            return;
        }
        db.sql("UPDATE users SET role = 'ADMIN' WHERE id = ?").param(id).update();
        audit.log(id, "FIRST_ADMIN", "PLAYER", id, "From the server's settings");
        log.info("{} is an administrator now", name);
    }
}
