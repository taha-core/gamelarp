package com.gamelarp.community;

import com.gamelarp.account.AppUserDetails;
import com.gamelarp.community.People.Visibility;
import com.gamelarp.feature.Feature;
import com.gamelarp.notice.Notifier;
import com.gamelarp.web.RateLimit;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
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

/**
 * Friends, followed, muted and blocked players. Following is one way and needs no answer; being
 * friends is mutual and has to be accepted. Blocking ends both, in both directions.
 */
@RestController
@Feature("community")
@RequestMapping("/api/me/people")
public class PeopleController {
    /** since: when it was asked or began. note: what came with a friend request. */
    public record Person(Player player, String note, Instant since) {}

    public record Everyone(List<Person> friends, List<Person> received, List<Person> sent, List<Person> following,
                           List<Person> followers, List<Person> muted, List<Person> blocked) {}

    public record Note(@Size(max = 200, message = "Keep the note under 200 characters.") String note) {}

    private record Row(String kind, String note, Instant since, String username, String displayName, String avatar,
                       Boolean openProfile) {}

    private final JdbcClient db;
    private final People people;
    private final Notifier notifier;
    private final RateLimit limits;

    public PeopleController(JdbcClient db, People people, Notifier notifier, RateLimit limits) {
        this.db = db;
        this.people = people;
        this.notifier = notifier;
        this.limits = limits;
    }

    @GetMapping
    public Everyone everyone(@AuthenticationPrincipal AppUserDetails me) {
        String person = Player.COLUMNS + " FROM users u" + Player.JOIN;
        List<Row> rows = db.sql("SELECT x.kind, x.note, x.since, " + person + """
                        JOIN (
                          SELECT CASE WHEN f.low_id = :me THEN f.high_id ELSE f.low_id END AS id,
                            CASE WHEN f.accepted_at IS NOT NULL THEN 'FRIEND' WHEN f.requested_by = :me THEN 'SENT' ELSE 'RECEIVED' END AS kind,
                            f.note, COALESCE(f.accepted_at, f.created_at) AS since
                          FROM friendships f WHERE f.low_id = :me OR f.high_id = :me
                          UNION ALL SELECT followed_id, 'FOLLOWING', NULL, created_at FROM follows WHERE follower_id = :me
                          UNION ALL SELECT follower_id, 'FOLLOWER', NULL, created_at FROM follows WHERE followed_id = :me
                          UNION ALL SELECT other_id, kind, NULL, created_at FROM player_blocks WHERE user_id = :me
                        ) x ON x.id = u.id WHERE u.suspended_at IS NULL ORDER BY u.username""")
                .param("me", me.getId()).query(Row.class).list();
        return new Everyone(of(rows, "FRIEND"), of(rows, "RECEIVED"), of(rows, "SENT"), of(rows, "FOLLOWING"),
                of(rows, "FOLLOWER"), of(rows, "MUTE"), of(rows, "BLOCK"));
    }

    private static List<Person> of(List<Row> rows, String kind) {
        return rows.stream().filter(r -> r.kind().equals(kind))
                .map(r -> new Person(Player.of(r.username(), r.displayName(), r.avatar(), r.openProfile()), r.note(), r.since()))
                .toList();
    }

    /** Players whose name starts with this and who have a profile for others. */
    @GetMapping("/search")
    public List<Player> search(@AuthenticationPrincipal AppUserDetails me, @RequestParam String q) {
        limits.check("people:" + me.getId(), 60, Duration.ofMinutes(1));
        String name = q.strip().replaceAll("[!%_]", "!$0");
        if (name.length() < 2) {
            return List.of();
        }
        return db.sql("SELECT " + Player.COLUMNS + " FROM users u" + Player.JOIN
                        + "WHERE (LOWER(u.username) LIKE LOWER(:name) ESCAPE '!' OR LOWER(u.display_name) LIKE LOWER(:name) ESCAPE '!') "
                        + "AND u.id <> :me AND u.suspended_at IS NULL AND ps.profile_visibility IN ('PUBLIC', 'FRIENDS') AND "
                        + People.NOT_BLOCKED.formatted("u.id") + " ORDER BY u.username LIMIT 10")
                .param("me", me.getId()).param("name", name + "%")
                .query((rs, n) -> Player.of(rs.getString(1), rs.getString(2), rs.getString(3), rs.getBoolean(4))).list();
    }

    @PostMapping("/{name}/{action}")
    @Transactional
    public Everyone act(@AuthenticationPrincipal AppUserDetails me, @PathVariable String name, @PathVariable String action,
                        @Valid @RequestBody(required = false) Note body) {
        Long other = people.find(name);
        if (other == null) {
            throw gone();
        }
        long id = me.getId();
        if (other == id) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "That's you.");
        }
        long low = Math.min(id, other);
        long high = Math.max(id, other);
        switch (action) {
            case "follow" -> {
                requireVisible(id, other, false);
                limits.check("follow:" + id, 60, Duration.ofHours(1));
                if (count("SELECT COUNT(*) FROM follows WHERE follower_id = ? AND followed_id = ?", id, other) == 0) {
                    db.sql("INSERT INTO follows (follower_id, followed_id) VALUES (?, ?)").params(id, other).update();
                    tell(id, other, "follow:" + id, " follows you", "/community?view=people");
                }
            }
            case "unfollow" -> update("DELETE FROM follows WHERE follower_id = ? AND followed_id = ?", id, other);
            case "request" -> request(id, other, body == null ? null : body.note());
            case "accept" -> accept(id, other);
            // Declining, taking a request back and ending a friendship all leave nothing behind.
            case "decline", "cancel", "unfriend" -> update("DELETE FROM friendships WHERE low_id = ? AND high_id = ?", low, high);
            case "block" -> {
                update("DELETE FROM friendships WHERE low_id = ? AND high_id = ?", low, high);
                update("DELETE FROM follows WHERE (follower_id = ? AND followed_id = ?) OR (follower_id = ? AND followed_id = ?)",
                        id, other, other, id);
                restrict(id, other, "BLOCK");
            }
            case "mute" -> restrict(id, other, "MUTE");
            case "unblock" -> update("DELETE FROM player_blocks WHERE user_id = ? AND other_id = ? AND kind = 'BLOCK'", id, other);
            case "unmute" -> update("DELETE FROM player_blocks WHERE user_id = ? AND other_id = ? AND kind = 'MUTE'", id, other);
            default -> throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Pick one of the listed options.");
        }
        return everyone(me);
    }

    private void request(long id, long other, String note) {
        requireVisible(id, other, true);
        Long asker = db.sql("SELECT requested_by FROM friendships WHERE low_id = ? AND high_id = ?")
                .params(Math.min(id, other), Math.max(id, other)).query(Long.class).optional().orElse(null);
        if (Objects.equals(asker, other) && !people.friends(id, other)) {
            // They asked first, so this is a yes.
            accept(id, other);
            return;
        }
        if (asker != null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    people.friends(id, other) ? "You're friends already." : "You asked already. Give them a moment.");
        }
        limits.check("friend:" + id, 20, Duration.ofHours(1));
        String clean = note == null || note.isBlank() ? null : note.strip();
        db.sql("INSERT INTO friendships (low_id, high_id, requested_by, note) VALUES (?, ?, ?, ?)")
                .params(Math.min(id, other), Math.max(id, other), id, clean).update();
        // Once a day at most, however often it is taken back and sent again.
        tell(id, other, "friend-request:" + id + ":" + LocalDate.now(), " wants to be friends", "/community?view=people");
    }

    private void accept(long id, long other) {
        int accepted = db.sql("UPDATE friendships SET accepted_at = CURRENT_TIMESTAMP(6) "
                        + "WHERE low_id = ? AND high_id = ? AND requested_by = ? AND accepted_at IS NULL")
                .params(Math.min(id, other), Math.max(id, other), other).update();
        if (accepted == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "That request is gone.");
        }
        tell(id, other, "friend-accept:" + id + ":" + LocalDate.now(), " is your friend now", "/community?view=people");
    }

    private void restrict(long id, long other, String kind) {
        update("DELETE FROM player_blocks WHERE user_id = ? AND other_id = ?", id, other);
        db.sql("INSERT INTO player_blocks (user_id, other_id, kind) VALUES (?, ?, ?)").params(id, other, kind).update();
    }

    /**
     * Whether somebody can be followed or asked. A private profile can't, unless the player is
     * looking for people to play with right now.
     */
    private void requireVisible(long id, long other, boolean asking) {
        Visibility profile = people.setting(other, "profile");
        boolean open = !people.blocked(id, other) && (people.canSee(id, other, profile)
                || asking && profile == Visibility.FRIENDS
                || asking && count("SELECT COUNT(*) FROM listings WHERE user_id = ? AND state = 'OPEN' AND expires_at > CURRENT_TIMESTAMP(6)", other) > 0);
        if (!open) {
            throw gone();
        }
    }

    private void tell(long from, long to, String key, String text, String link) {
        if (!people.muted(to, from)) {
            // Asking somebody shows them who asks, even with a private profile.
            String name = db.sql("SELECT username FROM users WHERE id = ?").param(from).query(String.class).single();
            notifier.send(to, Notifier.SOCIAL, key, name + text, link);
        }
    }

    private int count(String sql, Object... params) {
        return db.sql(sql).params(params).query(Integer.class).single();
    }

    private void update(String sql, Object... params) {
        db.sql(sql).params(params).update();
    }

    static ResponseStatusException gone() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "There's no player here, or they keep to themselves.");
    }
}
