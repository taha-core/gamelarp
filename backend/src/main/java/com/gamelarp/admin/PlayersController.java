package com.gamelarp.admin;

import com.gamelarp.account.AccountService;
import com.gamelarp.account.AppUserDetails;
import com.gamelarp.feature.Feature;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** Accounts, for administrators. Libraries, notes and settings stay the player's business. */
@RestController
@Feature("admin")
@RequestMapping("/api/admin/players")
public class PlayersController {
    static final int PAGE = 30;

    public record Account(long id, String username, String email, boolean verified, String role, Instant createdAt, LocalDate lastActive,
                          Instant suspendedAt, String suspendedReason, int games, int reviews, int upheldReports) {}

    public record Accounts(List<Account> items, boolean more) {}

    /** password and code: the administrator's own, asked again before giving somebody power. */
    public record Change(String reason, String role, String password, String code) {}

    private final JdbcClient db;
    private final Audit audit;
    private final AccountService accounts;

    public PlayersController(JdbcClient db, Audit audit, AccountService accounts) {
        this.db = db;
        this.audit = audit;
        this.accounts = accounts;
    }

    @GetMapping
    public Accounts search(@RequestParam(defaultValue = "") String q, @RequestParam(defaultValue = "all") String show,
                           @RequestParam(defaultValue = "1") int page) {
        String like = "%" + q.strip().toLowerCase().replaceAll("([!%_])", "!$1") + "%";
        List<Account> found = select("(LOWER(u.username) LIKE :like ESCAPE '!' OR LOWER(u.email) LIKE :like ESCAPE '!')"
                + switch (show) {
                    case "staff" -> " AND u.role <> 'PLAYER'";
                    case "suspended" -> " AND u.suspended_at IS NOT NULL";
                    default -> "";
                }, like, 0, Math.max(0, page - 1) * PAGE);
        return new Accounts(found.stream().limit(PAGE).toList(), found.size() > PAGE);
    }

    private List<Account> select(String where, String like, long id, int offset) {
        return db.sql("SELECT u.id, u.username, u.email, u.email_verified_at IS NOT NULL AS verified, u.role, u.created_at, "
                        + "(SELECT MAX(d.active_on) FROM daily_active d WHERE d.user_id = u.id) AS last_active, u.suspended_at, u.suspended_reason, "
                        + "(SELECT COUNT(*) FROM library_entries e WHERE e.user_id = u.id AND e.removed_at IS NULL) AS games, "
                        + "(SELECT COUNT(*) FROM reviews r WHERE r.user_id = u.id) AS reviews, "
                        + "(SELECT COUNT(*) FROM reports x WHERE x.target_type = 'PLAYER' AND x.target_id = u.id AND x.state = 'UPHELD') AS upheld_reports "
                        + "FROM users u WHERE " + where + " ORDER BY u.id DESC LIMIT " + (PAGE + 1) + " OFFSET " + offset)
                .param("like", like).param("id", id).query(Account.class).list();
    }

    private Account one(long id) {
        return select("u.id = :id AND :like = ''", "", id, 0).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "There is no such account."));
    }

    /** They are logged out at once and can't log in; nothing they have is deleted. */
    @Transactional
    @PostMapping("/{id}/suspend")
    public Account suspend(@AuthenticationPrincipal AppUserDetails me, @PathVariable long id, @RequestBody Change change) {
        one(id);
        String reason = Audit.reason(change.reason());
        if (id == me.getId()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "You can't suspend yourself.");
        }
        accounts.requireAnotherAdmin(id);
        db.sql("UPDATE users SET suspended_at = CURRENT_TIMESTAMP(6), suspended_reason = ? WHERE id = ?").params(reason, id).update();
        audit.log(me.getId(), "SUSPENDED", "PLAYER", id, reason);
        return one(id);
    }

    @Transactional
    @PostMapping("/{id}/restore")
    public Account restore(@AuthenticationPrincipal AppUserDetails me, @PathVariable long id) {
        one(id);
        db.sql("UPDATE users SET suspended_at = NULL, suspended_reason = NULL WHERE id = ?").param(id).update();
        audit.log(me.getId(), "RESTORED", "PLAYER", id, null);
        return one(id);
    }

    @Transactional
    @PostMapping("/{id}/role")
    public Account role(@AuthenticationPrincipal AppUserDetails me, @PathVariable long id, @RequestBody Change change) {
        if (change.role() == null || !Set.of("PLAYER", "MODERATOR", "ADMIN").contains(change.role())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Pick a role from the list.");
        }
        accounts.confirm(me.getId(), change.password(), change.code());
        Account before = one(id);
        if (!change.role().equals("ADMIN")) {
            accounts.requireAnotherAdmin(id);
        }
        db.sql("UPDATE users SET role = ? WHERE id = ?").params(change.role(), id).update();
        audit.log(me.getId(), "ROLE_CHANGED", "PLAYER", id, before.role() + " to " + change.role());
        return one(id);
    }
}
