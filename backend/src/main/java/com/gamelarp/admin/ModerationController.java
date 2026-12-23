package com.gamelarp.admin;

import com.gamelarp.account.AppUserDetails;
import com.gamelarp.catalog.GameCatalog;
import com.gamelarp.feature.Feature;
import com.gamelarp.notice.Notifier;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** Reports and what comes of them, for moderators and administrators. */
@RestController
@Feature("admin")
@RequestMapping("/api/staff")
public class ModerationController {
    public enum Type {
        REVIEW("reviews", "review"), THREAD("threads", "discussion"), REPLY("replies", "answer"), LISTING("listings", "listing"),
        PLAYER("users", "profile");

        final String table;
        final String word;

        Type(String table, String word) {
            this.table = table;
            this.word = word;
        }
    }

    public record Said(String by, String reason, String details, Instant createdAt) {}

    /** One reported post or player with everything said about it. */
    public record Case(Type type, long id, String gameSlug, String author, String text, boolean hidden, boolean gone, List<Said> reports,
                       String resolution, String handledBy) {}

    public enum Decision { HIDE, SHOW, KEEP }

    public record Verdict(@NotNull Type type, long id, @NotNull Decision decision, String reason) {}

    private record Row(long id, Type targetType, long targetId, String reason, String details, Instant createdAt, String reporter,
                       String resolution, String moderator) {}

    private record Target(String gameSlug, Long userId, String author, String text, boolean hidden) {}

    private final JdbcClient db;
    private final Audit audit;
    private final Notifier notifier;
    private final GameCatalog catalog;

    public ModerationController(JdbcClient db, Audit audit, Notifier notifier, GameCatalog catalog) {
        this.db = db;
        this.audit = audit;
        this.notifier = notifier;
        this.catalog = catalog;
    }

    @GetMapping("/reports")
    public List<Case> reports(@RequestParam(defaultValue = "false") boolean done, @RequestParam(defaultValue = "9223372036854775807") long before) {
        Map<String, List<Row>> cases = new LinkedHashMap<>();
        // shortcut: the 200 newest reports a page; count cases instead once one post collects that many.
        db.sql("SELECT r.id, r.target_type, r.target_id, r.reason, r.details, r.created_at, u.username AS reporter, r.resolution, "
                        + "m.username AS moderator FROM reports r LEFT JOIN users u ON u.id = r.reporter_id LEFT JOIN users m ON m.id = r.handled_by "
                        + "WHERE r.state " + (done ? "<>" : "=") + " 'OPEN' AND r.id < ? ORDER BY r.id DESC LIMIT 200")
                .param(before).query(Row.class).list()
                .forEach(row -> cases.computeIfAbsent(row.targetType() + " " + row.targetId(), key -> new ArrayList<>()).add(row));
        return cases.values().stream().map(rows -> {
            Row first = rows.getFirst();
            Target target = target(first.targetType(), first.targetId());
            return new Case(first.targetType(), first.targetId(), target == null ? null : target.gameSlug(), target == null ? null : target.author(),
                    target == null ? null : target.text(), target != null && target.hidden(), target == null,
                    rows.stream().map(r -> new Said(r.reporter(), r.reason(), r.details(), r.createdAt())).toList(), first.resolution(), first.moderator());
        }).toList();
    }

    @GetMapping("/reports/count")
    public Map<String, Integer> open() {
        return Map.of("open", db.sql("SELECT COUNT(*) FROM (SELECT DISTINCT target_type, target_id FROM reports WHERE state = 'OPEN') x").query(Integer.class).single());
    }

    /** Settles every open report about one post or player. SHOW brings back what was hidden. */
    @Transactional
    @PostMapping("/reports/settle")
    public Case settle(@AuthenticationPrincipal AppUserDetails me, @Valid @RequestBody Verdict verdict) {
        Type type = verdict.type();
        Target target = target(type, verdict.id());
        if (target == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "That is gone already.");
        }
        String reason = verdict.decision() == Decision.HIDE ? Audit.reason(verdict.reason())
                : verdict.reason() == null || verdict.reason().isBlank() ? null : Audit.reason(verdict.reason());
        if (target.userId() != null && target.userId() == me.getId()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This is about you. Somebody else has to decide.");
        }
        if (verdict.decision() != Decision.KEEP) {
            hide(type, verdict.id(), verdict.decision() == Decision.HIDE);
            audit.log(me.getId(), verdict.decision() == Decision.HIDE ? "HIDDEN" : "SHOWN_AGAIN", type.name(), verdict.id(), reason);
        }
        db.sql("UPDATE reports SET state = ?, handled_by = ?, resolution = ?, handled_at = CURRENT_TIMESTAMP(6) "
                        + "WHERE target_type = ? AND target_id = ? AND state = 'OPEN'")
                .params(verdict.decision() == Decision.HIDE ? "UPHELD" : "DISMISSED", me.getId(), reason, type.name(), verdict.id()).update();
        if (verdict.decision() == Decision.HIDE && target.userId() != null) {
            String what = type.word + (target.gameSlug() == null ? "" : " about " + catalog.title(target.gameSlug()));
            notifier.send(target.userId(), Notifier.ACCOUNT, "hidden:" + type + ":" + verdict.id() + ":" + System.currentTimeMillis(),
                    type == Type.PLAYER ? "A moderator cleared your profile: " + reason : "A moderator hid your " + what + ": " + reason, null);
        }
        Target now = target(type, verdict.id());
        return new Case(type, verdict.id(), now.gameSlug(), now.author(), now.text(), now.hidden(), false, List.of(), reason, me.getUsername());
    }

    private void hide(Type type, long id, boolean hide) {
        switch (type) {
            case REVIEW -> db.sql(hide ? "UPDATE reviews SET is_published = FALSE, hidden_by = 'MODERATOR' WHERE id = ? AND is_published = TRUE"
                    // One the author deleted stays deleted.
                    : "UPDATE reviews SET is_published = TRUE, hidden_by = NULL WHERE id = ? AND hidden_by = 'MODERATOR'").param(id).update();
            case THREAD, REPLY -> db.sql("UPDATE " + type.table + " SET state = ? WHERE id = ? AND state = ?")
                    .params(hide ? "HIDDEN" : "VISIBLE", id, hide ? "VISIBLE" : "HIDDEN").update();
            case LISTING -> db.sql("UPDATE listings SET state = ? WHERE id = ?" + (hide ? "" : " AND state = 'HIDDEN'"))
                    .params(hide ? "HIDDEN" : "CLOSED", id).update();
            // Nothing to bring back: the words and pictures are gone, the player can write new ones.
            case PLAYER -> {
                if (hide) {
                    db.sql("UPDATE users SET display_name = NULL WHERE id = ?").param(id).update();
                    db.sql("UPDATE profiles SET bio = NULL, avatar = NULL, banner = NULL WHERE user_id = ?").param(id).update();
                }
            }
        }
    }

    private Target target(Type type, long id) {
        String sql = switch (type) {
            case REVIEW -> "SELECT t.game_slug, t.user_id, COALESCE(u.username, t.author_name) AS author, t.body AS text, "
                    + "(t.is_published = FALSE) AS hidden FROM reviews t LEFT JOIN users u ON u.id = t.user_id WHERE t.id = ?";
            case THREAD -> "SELECT t.game_slug, t.user_id, u.username AS author, CONCAT(t.title, '\n', t.body) AS text, "
                    + "(t.state <> 'VISIBLE') AS hidden FROM threads t LEFT JOIN users u ON u.id = t.user_id WHERE t.id = ?";
            case REPLY -> "SELECT NULL AS game_slug, t.user_id, u.username AS author, t.body AS text, (t.state <> 'VISIBLE') AS hidden "
                    + "FROM replies t LEFT JOIN users u ON u.id = t.user_id WHERE t.id = ?";
            case LISTING -> "SELECT t.game_slug, t.user_id, u.username AS author, CONCAT(t.availability, '\n', COALESCE(t.note, '')) AS text, "
                    + "(t.state = 'HIDDEN') AS hidden FROM listings t JOIN users u ON u.id = t.user_id WHERE t.id = ?";
            case PLAYER -> "SELECT NULL AS game_slug, u.id AS user_id, u.username AS author, CONCAT(COALESCE(u.display_name, ''), '\n', "
                    + "COALESCE(p.bio, '')) AS text, FALSE AS hidden FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = ?";
        };
        return db.sql(sql).param(id).query(Target.class).optional().orElse(null);
    }
}
