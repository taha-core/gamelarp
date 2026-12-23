package com.gamelarp.community;

import static com.gamelarp.review.PlayerReviews.reactions;

import com.gamelarp.account.AppUserDetails;
import com.gamelarp.catalog.GameCatalog;
import com.gamelarp.feature.Feature;
import com.gamelarp.notice.Notifier;
import com.gamelarp.web.RateLimit;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * Discussions about a game, replies (to a discussion or a review) and likes. Anybody can read;
 * writing takes an account. Players who blocked each other don't see each other's posts.
 */
@RestController
@Feature("community")
public class Discussions {
    public enum Parent { REVIEW, THREAD }

    public enum Target { REVIEW, THREAD, REPLY }

    /** A list has no body: a title can be read by everybody, a text may have spoilers. */
    public record Thread(long id, String gameSlug, String title, String body, boolean spoilers, Player player, boolean mine,
                         Instant createdAt, Instant editedAt, Instant lastActive, int likes, int dislikes, Boolean liked, int replies) {}

    public record Threads(List<Thread> items, boolean more) {}

    public record Reply(long id, String body, boolean spoilers, Player player, boolean mine, Instant createdAt, Instant editedAt,
                        int likes, int dislikes, Boolean liked) {}

    public record Replies(List<Reply> items, boolean more) {}

    public record NewThread(
            @NotNull String gameSlug,
            @NotNull(message = TITLE) @Size(min = 5, max = 120, message = TITLE) String title,
            @NotNull(message = TEXT) @Size(min = 10, max = 4000, message = TEXT) String body,
            boolean spoilers) {
        static final String TITLE = "Give it a title of 5 to 120 characters.";
        static final String TEXT = "Write 10 to 4000 characters.";

        public NewThread {
            title = title == null ? null : title.strip().replaceAll("\\s+", " ");
            body = body == null ? null : body.strip();
        }
    }

    public record NewReply(
            @NotNull Parent type, long id,
            @NotNull(message = TEXT) @Size(min = 2, max = 2000, message = TEXT) String body,
            boolean spoilers) {
        static final String TEXT = "Write 2 to 2000 characters.";

        public NewReply {
            body = body == null ? null : body.strip();
        }
    }

    public record Reaction(@NotNull Target type, long id, Boolean liked) {}

    public record Reactions(int likes, int dislikes, Boolean liked) {}

    private record ThreadRow(long id, String gameSlug, String title, String body, boolean spoilers, Long userId, Instant createdAt,
                             Instant updatedAt, Instant lastActive, int likes, int dislikes, Boolean liked, int replies,
                             String username, String displayName, String avatar, Boolean openProfile) {}

    private record ReplyRow(long id, String body, boolean spoilers, Long userId, Instant createdAt, Instant updatedAt, int likes,
                            int dislikes, Boolean liked, String username, String displayName, String avatar, Boolean openProfile) {}

    private static final int THREADS = 20;
    private static final int REPLIES = 30;

    private final JdbcClient db;
    private final GameCatalog catalog;
    private final People people;
    private final Notifier notifier;
    private final RateLimit limits;

    public Discussions(JdbcClient db, GameCatalog catalog, People people, Notifier notifier, RateLimit limits) {
        this.db = db;
        this.catalog = catalog;
        this.people = people;
        this.notifier = notifier;
        this.limits = limits;
    }

    // --- Discussions -----------------------------------------------------------------------------

    /** The ones with the newest answers first, for one game or all of them. */
    @GetMapping("/api/threads")
    public Threads threads(@AuthenticationPrincipal AppUserDetails me, @RequestParam(required = false) String game,
                           @RequestParam(defaultValue = "1") int page) {
        List<Thread> found = threads(id(me), "AND (:game = '' OR t.game_slug = :game) ORDER BY t.last_active DESC, t.id DESC LIMIT "
                + (THREADS + 1) + " OFFSET " + THREADS * (Math.clamp(page, 1, 500) - 1), game == null ? "" : game, 0);
        return new Threads(found.stream().limit(THREADS).map(t -> new Thread(t.id(), t.gameSlug(), t.title(), null, t.spoilers(),
                t.player(), t.mine(), t.createdAt(), t.editedAt(), t.lastActive(), t.likes(), t.dislikes(), t.liked(), t.replies()))
                .toList(), found.size() > THREADS);
    }

    @GetMapping("/api/threads/{id}")
    public Thread thread(@AuthenticationPrincipal AppUserDetails me, @PathVariable long id) {
        return threads(id(me), "AND t.id = :id", "", id).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "That discussion is gone."));
    }

    private List<Thread> threads(long me, String where, String game, long id) {
        return db.sql("SELECT t.id, t.game_slug, t.title, t.body, t.spoilers, t.user_id, t.created_at, t.updated_at, t.last_active, "
                        + reactions("THREAD", "t.id") + ", (SELECT COUNT(*) FROM replies y WHERE y.parent_type = 'THREAD' "
                        + "AND y.parent_id = t.id AND y.state = 'VISIBLE') AS replies, " + Player.COLUMNS
                        + " FROM threads t LEFT JOIN users u ON u.id = t.user_id" + Player.JOIN
                        + "WHERE t.state = 'VISIBLE' AND (t.user_id IS NULL OR " + People.NOT_BLOCKED.formatted("t.user_id") + ") " + where)
                .param("me", me).param("game", game).param("id", id).query(ThreadRow.class).list().stream()
                .map(t -> new Thread(t.id(), t.gameSlug(), t.title(), t.body(), t.spoilers(),
                        Player.of(t.username(), t.displayName(), t.avatar(), t.openProfile()), t.userId() != null && t.userId() == me,
                        t.createdAt(), t.updatedAt(), t.lastActive(), t.likes(), t.dislikes(), t.liked(), t.replies()))
                .toList();
    }

    @PostMapping("/api/me/threads")
    @ResponseStatus(HttpStatus.CREATED)
    public Thread start(@AuthenticationPrincipal AppUserDetails me, @Valid @RequestBody NewThread thread) {
        if (!catalog.isPublished(thread.gameSlug())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Pick a game from the list first.");
        }
        limits.check("thread:" + me.getId(), 5, Duration.ofHours(1));
        refuseRepeat("SELECT COUNT(*) FROM threads WHERE user_id = ? AND body = ?", me.getId(), thread.body());
        var key = new GeneratedKeyHolder();
        db.sql("INSERT INTO threads (game_slug, user_id, title, body, spoilers) VALUES (?, ?, ?, ?, ?)")
                .params(thread.gameSlug(), me.getId(), thread.title(), thread.body(), thread.spoilers()).update(key, "id");
        return thread(me, key.getKey().longValue());
    }

    @PutMapping("/api/me/threads/{id}")
    public Thread edit(@AuthenticationPrincipal AppUserDetails me, @PathVariable long id, @Valid @RequestBody NewThread thread) {
        requireOwn(db.sql("UPDATE threads SET title = ?, body = ?, spoilers = ?, updated_at = CURRENT_TIMESTAMP(6) "
                        + "WHERE id = ? AND user_id = ? AND state = 'VISIBLE'")
                .params(thread.title(), thread.body(), thread.spoilers(), id, me.getId()).update());
        return thread(me, id);
    }

    @DeleteMapping("/api/me/threads/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteThread(@AuthenticationPrincipal AppUserDetails me, @PathVariable long id) {
        requireOwn(db.sql("UPDATE threads SET state = 'DELETED' WHERE id = ? AND user_id = ? AND state = 'VISIBLE'")
                .params(id, me.getId()).update());
    }

    // --- Replies ---------------------------------------------------------------------------------

    /** Oldest first, 30 at a time. */
    @GetMapping("/api/replies")
    public Replies replies(@AuthenticationPrincipal AppUserDetails me, @RequestParam Parent type, @RequestParam long id,
                           @RequestParam(defaultValue = "0") long after) {
        requireParent(type, id, id(me));
        List<Reply> found = replies(id(me), "AND y.parent_type = :type AND y.parent_id = :id AND y.id > :after ORDER BY y.id LIMIT "
                + (REPLIES + 1), type.name(), id, after);
        return new Replies(found.stream().limit(REPLIES).toList(), found.size() > REPLIES);
    }

    private List<Reply> replies(long me, String where, String type, long id, long after) {
        return db.sql("SELECT y.id, y.body, y.spoilers, y.user_id, y.created_at, y.updated_at, " + reactions("REPLY", "y.id") + ", "
                        + Player.COLUMNS + " FROM replies y LEFT JOIN users u ON u.id = y.user_id" + Player.JOIN
                        + "WHERE y.state = 'VISIBLE' AND (y.user_id IS NULL OR " + People.NOT_BLOCKED.formatted("y.user_id") + ") " + where)
                .param("me", me).param("type", type).param("id", id).param("after", after).query(ReplyRow.class).list().stream()
                .map(y -> new Reply(y.id(), y.body(), y.spoilers(), Player.of(y.username(), y.displayName(), y.avatar(), y.openProfile()),
                        y.userId() != null && y.userId() == me, y.createdAt(), y.updatedAt(), y.likes(), y.dislikes(), y.liked()))
                .toList();
    }

    @PostMapping("/api/me/replies")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Reply reply(@AuthenticationPrincipal AppUserDetails me, @Valid @RequestBody NewReply reply) {
        Long author = requireParent(reply.type(), reply.id(), me.getId());
        limits.check("reply:" + me.getId(), 30, Duration.ofMinutes(10));
        refuseRepeat("SELECT COUNT(*) FROM replies WHERE user_id = ? AND body = ? AND created_at > CURRENT_TIMESTAMP(6) - INTERVAL '1' HOUR",
                me.getId(), reply.body());
        var key = new GeneratedKeyHolder();
        db.sql("INSERT INTO replies (parent_type, parent_id, user_id, body, spoilers) VALUES (?, ?, ?, ?, ?)")
                .params(reply.type().name(), reply.id(), me.getId(), reply.body(), reply.spoilers()).update(key, "id");
        long id = key.getKey().longValue();
        if (reply.type() == Parent.THREAD) {
            db.sql("UPDATE threads SET last_active = CURRENT_TIMESTAMP(6) WHERE id = ?").param(reply.id()).update();
        }
        if (author != null && author != me.getId() && !people.muted(author, me.getId())) {
            boolean thread = reply.type() == Parent.THREAD;
            String slug = db.sql("SELECT game_slug FROM " + (thread ? "threads" : "reviews") + " WHERE id = ?").param(reply.id())
                    .query(String.class).single();
            // The text stays out of it: it may have spoilers.
            notifier.send(author, Notifier.SOCIAL, "reply:" + id, people.player(me.getId()).username() + " answered your "
                    + (thread ? "discussion about " : "review of ") + catalog.title(slug),
                    thread ? "/community/" + reply.id() : "/games/" + slug + "#review");
        }
        return one(me, id);
    }

    @PutMapping("/api/me/replies/{id}")
    public Reply editReply(@AuthenticationPrincipal AppUserDetails me, @PathVariable long id, @Valid @RequestBody NewReply reply) {
        requireOwn(db.sql("UPDATE replies SET body = ?, spoilers = ?, updated_at = CURRENT_TIMESTAMP(6) WHERE id = ? AND user_id = ? AND state = 'VISIBLE'")
                .params(reply.body(), reply.spoilers(), id, me.getId()).update());
        return one(me, id);
    }

    @DeleteMapping("/api/me/replies/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteReply(@AuthenticationPrincipal AppUserDetails me, @PathVariable long id) {
        requireOwn(db.sql("UPDATE replies SET state = 'DELETED' WHERE id = ? AND user_id = ? AND state = 'VISIBLE'")
                .params(id, me.getId()).update());
    }

    private Reply one(AppUserDetails me, long id) {
        return replies(me.getId(), "AND y.id = :id", "", id, 0).getFirst();
    }

    // --- Likes -----------------------------------------------------------------------------------

    /** One per player and post. liked: true, false, or null to take it back. */
    @PutMapping("/api/me/reactions")
    @Transactional
    public Reactions react(@AuthenticationPrincipal AppUserDetails me, @Valid @RequestBody Reaction reaction) {
        limits.check("react:" + me.getId(), 120, Duration.ofMinutes(10));
        Long author = author(reaction.type(), reaction.id(), me.getId());
        if (author != null && author == me.getId()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "That's your own.");
        }
        db.sql("DELETE FROM reactions WHERE target_type = ? AND target_id = ? AND user_id = ?")
                .params(reaction.type().name(), reaction.id(), me.getId()).update();
        if (reaction.liked() != null) {
            db.sql("INSERT INTO reactions (target_type, target_id, user_id, liked) VALUES (?, ?, ?, ?)")
                    .params(reaction.type().name(), reaction.id(), me.getId(), reaction.liked()).update();
        }
        return db.sql("SELECT " + reactions(reaction.type().name(), ":id")).param("id", reaction.id()).param("me", me.getId())
                .query(Reactions.class).single();
    }

    // --- Shared ----------------------------------------------------------------------------------

    private Long requireParent(Parent type, long id, long me) {
        return author(Target.valueOf(type.name()), id, me);
    }

    private record Post(Long userId, String parentType, Long parentId) {}

    /** Who wrote a post, if the reader can see it and what it belongs to. Null for a guest or a deleted player. */
    Long author(Target type, long id, long me) {
        String sql = switch (type) {
            case REVIEW -> "SELECT user_id, NULL AS parent_type, NULL AS parent_id FROM reviews WHERE id = ? AND is_published = TRUE";
            case THREAD -> "SELECT user_id, NULL AS parent_type, NULL AS parent_id FROM threads WHERE id = ? AND state = 'VISIBLE'";
            case REPLY -> "SELECT user_id, parent_type, parent_id FROM replies WHERE id = ? AND state = 'VISIBLE'";
        };
        Post post = db.sql(sql).param(id).query(Post.class).optional().orElseThrow(Discussions::gone);
        if (post.userId() != null && me != 0 && people.blocked(me, post.userId())) {
            throw gone();
        }
        if (post.parentType() != null) {
            author(Target.valueOf(post.parentType()), post.parentId(), me);
        }
        return post.userId();
    }

    private void refuseRepeat(String sql, long me, String body) {
        if (db.sql(sql).params(me, body).query(Integer.class).single() > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "You said exactly that already.");
        }
    }

    private static long id(AppUserDetails me) {
        return me == null ? 0 : me.getId();
    }

    private static void requireOwn(int rows) {
        if (rows == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "That post is gone, or it isn't yours.");
        }
    }

    static ResponseStatusException gone() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "That post is gone.");
    }
}
