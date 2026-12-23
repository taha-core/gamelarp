package com.gamelarp.admin;

import com.gamelarp.account.AppUserDetails;
import com.gamelarp.feature.Feature;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** Messages from the contact page. Private: only administrators read them, and the log never quotes them. */
@RestController
@Feature("admin")
@RequestMapping("/api/admin/messages")
public class InboxController {
    static final Set<String> STATES = Set.of("NEW", "READ", "RESOLVED", "ARCHIVED");

    public record Message(long id, String name, String email, String message, String state, Instant createdAt, Instant handledAt, String handledBy) {}

    public record Change(String state) {}

    private static final String SELECT = "SELECT m.id, m.name, m.email, m.message, m.state, m.created_at, m.handled_at, u.username AS handled_by "
            + "FROM contact_messages m LEFT JOIN users u ON u.id = m.handled_by WHERE ";

    private final JdbcClient db;

    public InboxController(JdbcClient db) {
        this.db = db;
    }

    /** state: one of the four, or OPEN for everything that isn't resolved or archived. */
    @GetMapping
    public List<Message> list(@RequestParam(defaultValue = "OPEN") String state, @RequestParam(defaultValue = "9223372036854775807") long before) {
        String which = state.equals("OPEN") ? "m.state IN ('NEW', 'READ')" : STATES.contains(state) ? "m.state = '" + state + "'" : "FALSE";
        return db.sql(SELECT + which + " AND m.id < ? ORDER BY m.id DESC LIMIT 30").param(before).query(Message.class).list();
    }

    @GetMapping("/count")
    public Map<String, Integer> unread() {
        return Map.of("new", db.sql("SELECT COUNT(*) FROM contact_messages WHERE state = 'NEW'").query(Integer.class).single());
    }

    @PostMapping("/{id}")
    public Message move(@AuthenticationPrincipal AppUserDetails me, @PathVariable long id, @RequestBody Change change) {
        if (change.state() == null || !STATES.contains(change.state())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Pick a state from the list.");
        }
        db.sql("UPDATE contact_messages SET state = ?, handled_by = ?, handled_at = CURRENT_TIMESTAMP(6) WHERE id = ?")
                .params(change.state(), me.getId(), id).update();
        return db.sql(SELECT + "m.id = ?").param(id).query(Message.class).optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "There is no such message."));
    }
}
