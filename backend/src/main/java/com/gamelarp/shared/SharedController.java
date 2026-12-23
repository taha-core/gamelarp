package com.gamelarp.shared;

import com.fasterxml.jackson.annotation.JsonRawValue;
import com.gamelarp.account.AppUserDetails;
import com.gamelarp.community.People;
import com.gamelarp.feature.Features;
import com.gamelarp.web.RateLimit;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * Collections and yearly recaps that a player shared by link. Whoever has the link can open it
 * until the player takes it back; anything else is "not found", without saying why.
 */
@RestController
public class SharedController {
    public record SharedCollection(String kind, String owner, String name, String description, String coverSlug,
                                   List<String> games) {}

    public record SharedRecap(String kind, @JsonRawValue String content) {}

    private record Row(long id, long userId, String owner, String name, String description, String coverSlug) {}

    private record Page(long userId, String content) {}

    private final JdbcClient db;
    private final People people;
    private final Features features;
    private final RateLimit limit;

    public SharedController(JdbcClient db, People people, Features features, RateLimit limit) {
        this.db = db;
        this.people = people;
        this.features = features;
        this.limit = limit;
    }

    @GetMapping("/api/shared/{token}")
    public Object shared(@PathVariable String token, @AuthenticationPrincipal AppUserDetails me, HttpServletRequest request) {
        limit.check("shared:" + request.getRemoteAddr(), 300, Duration.ofMinutes(10));
        if (features.on("library")) {
            Row row = db.sql("SELECT c.id, c.user_id, COALESCE(u.display_name, u.username) AS owner, c.name, c.description, "
                            + "c.cover_slug FROM collections c JOIN users u ON u.id = c.user_id WHERE c.share_token = ?")
                    .param(token).query(Row.class).optional().orElse(null);
            if (row != null && open(me, row.userId())) {
                return new SharedCollection("collection", row.owner(), row.name(), row.description(), row.coverSlug(),
                        db.sql("SELECT game_slug FROM collection_items WHERE collection_id = ? ORDER BY position, added_at")
                                .param(row.id()).query(String.class).list());
            }
        }
        if (features.on("history")) {
            Page page = db.sql("SELECT user_id, content FROM shared_pages WHERE token = ?").param(token)
                    .query(Page.class).optional().orElse(null);
            if (page != null && open(me, page.userId())) {
                return new SharedRecap("recap", page.content());
            }
        }
        throw new ResponseStatusException(HttpStatus.NOT_FOUND, "This link doesn't lead anywhere anymore.");
    }

    private boolean open(AppUserDetails viewer, long owner) {
        return people.canSee(viewer == null ? null : viewer.getId(), owner, People.Visibility.PUBLIC);
    }
}
