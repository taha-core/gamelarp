package com.gamelarp.notice;

import com.gamelarp.account.AppUserDetails;
import com.gamelarp.feature.Feature;
import java.time.Instant;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** The bell in the header. */
@RestController
@Feature("account")
@RequestMapping("/api/me/notifications")
public class NotificationController {
    private static final int PAGE = 20;

    public record Item(long id, String category, String text, String link, Instant createdAt, boolean seen) {}

    public record Items(List<Item> items, boolean more, int unread) {}

    private final JdbcClient db;

    public NotificationController(JdbcClient db) {
        this.db = db;
    }

    @GetMapping
    public Items list(@RequestParam(defaultValue = "9223372036854775807") long before,
                      @AuthenticationPrincipal AppUserDetails me) {
        List<Item> items = db.sql("SELECT id, category, text, link, created_at, read_at IS NOT NULL AS seen FROM notifications "
                        + "WHERE user_id = ? AND id < ? ORDER BY id DESC LIMIT " + (PAGE + 1))
                .params(me.getId(), before).query(Item.class).list();
        int unread = db.sql("SELECT COUNT(*) FROM notifications WHERE user_id = ? AND read_at IS NULL")
                .param(me.getId()).query(Integer.class).single();
        return new Items(items.subList(0, Math.min(PAGE, items.size())), items.size() > PAGE, unread);
    }

    /** Marks one as read, or without an id everything. */
    @PostMapping("/read")
    public Items read(@RequestParam(required = false) Long id, @AuthenticationPrincipal AppUserDetails me) {
        db.sql("UPDATE notifications SET read_at = CURRENT_TIMESTAMP(6) WHERE user_id = :me AND read_at IS NULL "
                + (id == null ? "" : "AND id = :id")).param("me", me.getId()).param("id", id).update();
        return list(Long.MAX_VALUE, me);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable long id, @AuthenticationPrincipal AppUserDetails me) {
        db.sql("DELETE FROM notifications WHERE id = ? AND user_id = ?").params(id, me.getId()).update();
    }
}
