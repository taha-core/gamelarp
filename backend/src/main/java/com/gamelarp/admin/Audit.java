package com.gamelarp.admin;

import com.gamelarp.feature.Feature;
import java.time.Instant;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** What staff did: who, what, to which account, post or game, and why. Never what a private text said. */
@RestController
@Feature("admin")
public class Audit {
    public record Entry(long id, String actor, String action, String targetType, String targetId, String reason, Instant createdAt) {}

    private final JdbcClient db;

    public Audit(JdbcClient db) {
        this.db = db;
    }

    public void log(long actor, String action, String type, Object target, String reason) {
        db.sql("INSERT INTO audit_log (actor_id, action, target_type, target_id, reason) VALUES (?, ?, ?, ?, ?)")
                .params(actor, action, type, String.valueOf(target), reason).update();
    }

    /** The words that go into the log and to the player. */
    public static String reason(String text) {
        String reason = text == null ? "" : text.strip();
        if (reason.length() < 3 || reason.length() > 300) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Give a reason of 3 to 300 characters.");
        }
        return reason;
    }

    @GetMapping("/api/admin/log")
    public List<Entry> entries(@RequestParam(defaultValue = "9223372036854775807") long before) {
        return db.sql("SELECT a.id, u.username AS actor, a.action, a.target_type, a.target_id, a.reason, a.created_at FROM audit_log a "
                + "LEFT JOIN users u ON u.id = a.actor_id WHERE a.id < ? ORDER BY a.id DESC LIMIT 50").param(before).query(Entry.class).list();
    }
}
