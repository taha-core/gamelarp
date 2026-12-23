package com.gamelarp.review;

import com.gamelarp.account.AppUserDetails;
import com.gamelarp.community.Feed;
import com.gamelarp.community.People;
import com.gamelarp.community.Player;
import com.gamelarp.feature.Feature;
import com.gamelarp.web.RateLimit;
import jakarta.validation.Valid;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * Reviews that belong to an account: one per game, and their author can change or delete them.
 * Guest reviews and everything from before accounts keep the name they were signed with.
 */
@RestController
@Feature("community")
@RequestMapping("/api/me/reviews")
public class PlayerReviews {
    private record Row(long id, String gameSlug, int rating, String vibe, String authorName, Integer hoursPlayed, String body,
                       boolean containsSpoilers, Instant createdAt, Instant updatedAt, Long userId, int likes, int dislikes,
                       Boolean liked, int replies, String username, String displayName, String avatar, Boolean openProfile) {}

    private final JdbcClient db;
    private final Feed feed;
    private final People people;
    private final RateLimit limits;

    public PlayerReviews(JdbcClient db, Feed feed, People people, RateLimit limits) {
        this.db = db;
        this.people = people;
        this.feed = feed;
        this.limits = limits;
    }

    /** me is 0 for a guest. */
    List<ReviewResponse> list(String slug, long me) {
        return db.sql("SELECT r.id, r.game_slug, r.rating, r.vibe, r.author_name, r.hours_played, r.body, r.contains_spoilers, "
                        + "r.created_at, r.updated_at, r.user_id, " + reactions("REVIEW", "r.id") + ", "
                        + "(SELECT COUNT(*) FROM replies y WHERE y.parent_type = 'REVIEW' AND y.parent_id = r.id AND y.state = 'VISIBLE') AS replies, "
                        + Player.COLUMNS + " FROM reviews r LEFT JOIN users u ON u.id = r.user_id" + Player.JOIN
                        + "WHERE r.game_slug = :slug AND r.is_published = TRUE AND (r.user_id IS NULL OR "
                        + People.NOT_BLOCKED.formatted("r.user_id") + ") ORDER BY r.created_at DESC, r.id DESC")
                .param("slug", slug).param("me", me).query(Row.class).list().stream().map(r -> response(r, me)).toList();
    }

    /** SQL for how a post was received, and what the reader (:me) said. */
    public static String reactions(String type, String id) {
        String from = "FROM reactions x WHERE x.target_type = '" + type + "' AND x.target_id = " + id;
        return "(SELECT COUNT(*) " + from + " AND x.liked = TRUE) AS likes, (SELECT COUNT(*) " + from + " AND x.liked = FALSE) AS dislikes, "
                + "(SELECT x.liked " + from + " AND x.user_id = :me) AS liked";
    }

    private static ReviewResponse response(Row r, long me) {
        Player player = Player.of(r.username(), r.displayName(), r.avatar(), r.openProfile());
        // An account can be renamed; its reviews follow.
        return new ReviewResponse(r.id(), r.gameSlug(), r.rating(), r.vibe(), player == null ? r.authorName() : player.name(),
                r.hoursPlayed(), r.body(), r.containsSpoilers(), r.createdAt(),
                new ReviewResponse.Extra(player, r.userId() != null && r.userId() == me, r.updatedAt(), r.likes(), r.dislikes(),
                        r.liked(), r.replies()));
    }

    ReviewResponse create(AppUserDetails me, String slug, ReviewRequest request) {
        limits.check("review:" + me.getId(), 20, Duration.ofHours(1));
        // One a moderator hid still counts, or hiding it would mean nothing.
        String before = db.sql("SELECT CASE WHEN is_published = TRUE THEN 'SHOWN' ELSE 'HIDDEN' END FROM reviews WHERE user_id = ? AND game_slug = ? "
                        + "AND (is_published = TRUE OR hidden_by = 'MODERATOR') LIMIT 1")
                .params(me.getId(), slug).query(String.class).optional().orElse(null);
        if (before != null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, before.equals("SHOWN")
                    ? "You already reviewed this one. Change that review instead."
                    : "A moderator hid your review of this game, so you can't post another one.");
        }
        db.sql("INSERT INTO reviews (game_slug, author_name, rating, vibe, hours_played, body, contains_spoilers, is_published, created_at, user_id) "
                        + "VALUES (?, ?, ?, ?, ?, ?, ?, TRUE, CURRENT_TIMESTAMP(6), ?)")
                .params(slug, people.player(me.getId()).username(), request.rating(), request.vibe(), request.hoursPlayed(), request.body(),
                        request.containsSpoilers(), me.getId()).update();
        ReviewResponse saved = list(slug, me.getId()).stream().filter(r -> r.community().mine()).findFirst().orElseThrow();
        feed.record(me.getId(), "REVIEW", "review:" + slug, slug, saved.id(), "PUBLIC");
        return saved;
    }

    @PutMapping("/{id}")
    public ReviewResponse change(@AuthenticationPrincipal AppUserDetails me, @PathVariable long id, @Valid @RequestBody ReviewRequest request) {
        int changed = db.sql("UPDATE reviews SET rating = ?, vibe = ?, hours_played = ?, body = ?, contains_spoilers = ?, "
                        + "updated_at = CURRENT_TIMESTAMP(6) WHERE id = ? AND user_id = ? AND is_published = TRUE")
                .params(request.rating(), request.vibe(), request.hoursPlayed(), request.body(), request.containsSpoilers(), id, me.getId())
                .update();
        requireOwn(changed);
        String slug = db.sql("SELECT game_slug FROM reviews WHERE id = ?").param(id).query(String.class).single();
        return list(slug, me.getId()).stream().filter(r -> r.id() == id).findFirst().orElseThrow();
    }

    /** Kept but unseen, in case it was reported. Deleting the account deletes it for good. */
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@AuthenticationPrincipal AppUserDetails me, @PathVariable long id) {
        requireOwn(db.sql("UPDATE reviews SET is_published = FALSE, hidden_by = 'AUTHOR' WHERE id = ? AND user_id = ? AND is_published = TRUE")
                .params(id, me.getId()).update());
    }

    private static void requireOwn(int rows) {
        if (rows == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "That review is gone, or it isn't yours.");
        }
    }
}
