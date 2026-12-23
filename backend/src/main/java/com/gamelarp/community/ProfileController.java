package com.gamelarp.community;

import com.gamelarp.account.AppUserDetails;
import com.gamelarp.community.People.Visibility;
import com.gamelarp.feature.Feature;
import com.gamelarp.feature.Features;
import com.gamelarp.media.MediaStore;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

/** The page a player shows to others, and the form that fills it. */
@RestController
@Feature("community")
public class ProfileController {
    /** showcase: badge keys, collections: collection ids, both in the order the player picked. */
    public record Mine(String displayName, String bio, String avatar, String banner, String title, boolean showStats,
                       boolean showReviews, boolean showBadges, List<String> showcase, List<Long> collections) {}

    /** A null field is left as it is; "" clears a text. */
    public record Change(
            @Size(max = 40, message = "Keep the name under 40 characters.") String displayName,
            @Size(max = 300, message = "Keep the bio under 300 characters.") String bio,
            @Size(max = 40) String title, Boolean showStats, Boolean showReviews, Boolean showBadges,
            @Size(max = 6, message = "Pick up to 6 badges.") List<String> showcase,
            @Size(max = 6, message = "Pick up to 6 collections.") List<Long> collections) {}

    public record Stats(int games, int finished, int reviews) {}

    public record ShownCollection(long id, String name, String description, String coverSlug, List<String> games) {}

    public record ShownReview(long id, String gameSlug, int rating, String vibe, String body, boolean containsSpoilers,
                              Instant createdAt) {}

    /** friend: NONE, SENT, RECEIVED or FRIENDS. */
    public record Relation(boolean self, boolean following, String friend, boolean muted) {}

    /**
     * limited: only the name and picture, because the rest is for friends. favourites is null when
     * the viewer may not see the player's games; stats and reviews when the player hides them.
     */
    public record Profile(String username, String displayName, String avatar, boolean limited, String banner, String bio,
                          String title, Instant since, Stats stats, List<String> favourites, boolean gamesOpen,
                          List<ShownCollection> collections, List<String> badges, List<ShownReview> reviews, List<Account> accounts, Relation relation) {}

    /** An account somewhere else that the player chose to show. */
    public record Account(String provider, String name, String url) {}

    public record ShownGame(String gameSlug, String status) {}

    private record Row(String username, String displayName, Instant createdAt, String bio, String avatar, String banner,
                       String title, boolean showStats, boolean showReviews, boolean showBadges, String showcase,
                       String collections) {}

    private record CollectionRow(long id, String name, String description, String coverSlug) {}

    private final JdbcClient db;
    private final People people;
    private final MediaStore media;
    private final Features features;

    public ProfileController(JdbcClient db, People people, MediaStore media, Features features) {
        this.features = features;
        this.db = db;
        this.people = people;
        this.media = media;
    }

    // --- What others see -------------------------------------------------------------------------

    /** as=visitor shows a player their own page the way a stranger gets it. */
    @GetMapping("/api/players/{name}")
    public Profile profile(@PathVariable String name, @RequestParam(required = false) String as,
                           @AuthenticationPrincipal AppUserDetails me) {
        Long owner = people.find(name);
        if (owner == null) {
            throw PeopleController.gone();
        }
        Long viewer = me == null || "visitor".equals(as) ? null : me.getId();
        boolean self = viewer != null && viewer.equals(owner);
        Visibility setting = people.setting(owner, "profile");
        Row row = row(owner);
        if (!people.canSee(viewer, owner, setting)) {
            if (setting != Visibility.FRIENDS || viewer != null && people.blocked(viewer, owner)) {
                throw PeopleController.gone();
            }
            return new Profile(row.username(), row.displayName(), row.avatar(), true, null, null, null, null, null, null,
                    false, List.of(), List.of(), null, List.of(), relation(viewer, owner));
        }
        boolean games = people.canSee(viewer, owner, people.setting(owner, "collection"));
        return new Profile(row.username(), row.displayName(), row.avatar(), false, row.banner(), row.bio(), row.title(),
                row.createdAt(), row.showStats() ? stats(owner) : null, games ? favourites(owner) : null, games && !self,
                collections(owner, viewer, row.collections()), row.showBadges() ? badges(owner, row.showcase()) : List.of(),
                row.showReviews() ? reviews(owner) : null, accounts(owner), relation(viewer, owner));
    }

    /** The games of a player who shares them, to compare with. No hours, dates or notes. */
    @GetMapping("/api/players/{name}/games")
    public List<ShownGame> games(@PathVariable String name, @AuthenticationPrincipal AppUserDetails me) {
        Long owner = people.find(name);
        Long viewer = me == null ? null : me.getId();
        if (owner == null || !people.canSee(viewer, owner, people.setting(owner, "profile"))
                || !people.canSee(viewer, owner, people.setting(owner, "collection"))) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "They keep their games to themselves.");
        }
        return db.sql("SELECT game_slug, status FROM library_entries WHERE user_id = ? AND removed_at IS NULL ORDER BY game_slug")
                .param(owner).query(ShownGame.class).list();
    }

    private Row row(long id) {
        return db.sql("""
                        SELECT u.username, u.display_name, u.created_at, p.bio, p.avatar, p.banner, p.title,
                          COALESCE(p.show_stats, FALSE) AS show_stats, COALESCE(p.show_reviews, TRUE) AS show_reviews,
                          COALESCE(p.show_badges, TRUE) AS show_badges, COALESCE(p.showcase, '') AS showcase,
                          COALESCE(p.collections, '') AS collections
                        FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = ?""")
                .param(id).query(Row.class).single();
    }

    private Stats stats(long id) {
        return db.sql("""
                        SELECT (SELECT COUNT(*) FROM library_entries WHERE user_id = :id AND removed_at IS NULL),
                          (SELECT COUNT(DISTINCT p.entry_id) FROM playthroughs p JOIN library_entries e ON e.id = p.entry_id
                            WHERE e.user_id = :id AND e.removed_at IS NULL AND p.completed = TRUE),
                          (SELECT COUNT(*) FROM reviews WHERE user_id = :id AND is_published = TRUE)""")
                .param("id", id).query((rs, n) -> new Stats(rs.getInt(1), rs.getInt(2), rs.getInt(3))).single();
    }

    private List<Account> accounts(long id) {
        return !features.on("connections") ? List.of()
                : db.sql("SELECT provider, COALESCE(display_name, 'Profile') AS name, "
                        + "CASE WHEN provider = 'STEAM' THEN CONCAT('https://steamcommunity.com/profiles/', external_id) END AS url "
                        + "FROM connections WHERE user_id = ? AND show_on_profile = TRUE ORDER BY provider").param(id).query(Account.class).list();
    }

    private List<String> favourites(long id) {
        return db.sql("SELECT game_slug FROM game_marks WHERE user_id = ? AND favourite = TRUE ORDER BY updated_at DESC LIMIT 24")
                .param(id).query(String.class).list();
    }

    /** The ones the player picked for the page and that this viewer may see. */
    private List<ShownCollection> collections(long owner, Long viewer, String picked) {
        List<Long> ids = ids(picked);
        if (ids.isEmpty()) {
            return List.of();
        }
        List<CollectionRow> rows = db.sql("SELECT c.id, c.name, c.description, c.cover_slug FROM collections c JOIN users u ON u.id = c.user_id "
                        + "WHERE c.user_id = :owner AND c.id IN (:ids) AND " + People.VISIBLE.formatted("c.visibility"))
                .param("owner", owner).param("ids", ids).param("me", viewer == null ? 0 : viewer).query(CollectionRow.class).list();
        return ids.stream().flatMap(id -> rows.stream().filter(r -> r.id() == id))
                .map(r -> new ShownCollection(r.id(), r.name(), r.description(), r.coverSlug(),
                        db.sql("SELECT game_slug FROM collection_items WHERE collection_id = ? ORDER BY position, added_at")
                                .param(r.id()).query(String.class).list()))
                .toList();
    }

    /** Every badge, the picked ones first. */
    private List<String> badges(long id, String showcase) {
        List<String> earned = earned(id);
        List<String> first = split(showcase).stream().filter(earned::contains).toList();
        return java.util.stream.Stream.concat(first.stream(), earned.stream().filter(b -> !first.contains(b))).toList();
    }

    private List<String> earned(long id) {
        return db.sql("SELECT badge FROM badges WHERE user_id = ? AND revoked_at IS NULL ORDER BY earned_at DESC, badge")
                .param(id).query(String.class).list();
    }

    // shortcut: the newest 30, add pages when players write more than that
    private List<ShownReview> reviews(long id) {
        return db.sql("SELECT id, game_slug, rating, vibe, body, contains_spoilers, created_at FROM reviews "
                        + "WHERE user_id = ? AND is_published = TRUE ORDER BY id DESC LIMIT 30")
                .param(id).query(ShownReview.class).list();
    }

    private Relation relation(Long viewer, long owner) {
        if (viewer == null || viewer == owner) {
            return new Relation(viewer != null, false, "NONE", false);
        }
        boolean following = db.sql("SELECT COUNT(*) FROM follows WHERE follower_id = ? AND followed_id = ?")
                .params(viewer, owner).query(Integer.class).single() > 0;
        String friend = db.sql("SELECT CASE WHEN accepted_at IS NOT NULL THEN 'FRIENDS' WHEN requested_by = ? THEN 'SENT' ELSE 'RECEIVED' END "
                        + "FROM friendships WHERE low_id = ? AND high_id = ?")
                .params(viewer, Math.min(viewer, owner), Math.max(viewer, owner)).query(String.class).optional().orElse("NONE");
        return new Relation(false, following, friend, people.muted(viewer, owner));
    }

    // --- The player's own form -------------------------------------------------------------------

    @GetMapping("/api/me/profile")
    public Mine mine(@AuthenticationPrincipal AppUserDetails me) {
        Row r = row(me.getId());
        return new Mine(r.displayName(), r.bio(), r.avatar(), r.banner(), r.title(), r.showStats(), r.showReviews(),
                r.showBadges(), split(r.showcase()), ids(r.collections()));
    }

    @PatchMapping("/api/me/profile")
    @Transactional
    public Mine change(@AuthenticationPrincipal AppUserDetails me, @Valid @RequestBody Change change) {
        long id = me.getId();
        requireRow(id);
        if (change.displayName() != null) {
            String name = change.displayName().replaceAll("[\\p{Cntrl}\\p{Cf}]", "").strip();
            if (!name.isEmpty() && db.sql("SELECT COUNT(*) FROM users WHERE LOWER(username) = LOWER(?) AND id <> ?")
                    .params(name, id).query(Integer.class).single() > 0) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "That's somebody else's username.");
            }
            db.sql("UPDATE users SET display_name = ? WHERE id = ?").params(name.isEmpty() ? null : name, id).update();
        }
        if (change.bio() != null) {
            set(id, "bio", change.bio().isBlank() ? null : change.bio().strip());
        }
        List<String> earned = earned(id);
        if (change.title() != null) {
            if (!change.title().isEmpty() && !earned.contains(change.title())) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "You haven't earned that title yet.");
            }
            set(id, "title", change.title().isEmpty() ? null : change.title());
        }
        if (change.showStats() != null) {
            set(id, "show_stats", change.showStats());
        }
        if (change.showReviews() != null) {
            set(id, "show_reviews", change.showReviews());
        }
        if (change.showBadges() != null) {
            set(id, "show_badges", change.showBadges());
        }
        if (change.showcase() != null) {
            if (!earned.containsAll(change.showcase())) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "You haven't earned that badge yet.");
            }
            set(id, "showcase", change.showcase().stream().distinct().collect(Collectors.joining(",")));
        }
        if (change.collections() != null) {
            List<Long> own = db.sql("SELECT id FROM collections WHERE user_id = ?").param(id).query(Long.class).list();
            if (!own.containsAll(change.collections())) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "That collection is gone.");
            }
            set(id, "collections", change.collections().stream().distinct().map(String::valueOf).collect(Collectors.joining(",")));
        }
        return mine(me);
    }

    @PostMapping("/api/me/profile/{what:avatar|banner}")
    public Mine upload(@AuthenticationPrincipal AppUserDetails me, @PathVariable String what, @RequestParam MultipartFile file) {
        requireRow(me.getId());
        String name = media.save(me.getId(), MediaStore.Kind.valueOf(what.toUpperCase(java.util.Locale.ROOT)), file).name();
        replace(me.getId(), what, name);
        return mine(me);
    }

    @DeleteMapping("/api/me/profile/{what:avatar|banner}")
    public Mine remove(@AuthenticationPrincipal AppUserDetails me, @PathVariable String what) {
        requireRow(me.getId());
        replace(me.getId(), what, null);
        return mine(me);
    }

    private void replace(long id, String what, String name) {
        Row before = row(id);
        set(id, what, name);
        String old = what.equals("avatar") ? before.avatar() : before.banner();
        if (old != null) {
            media.delete(old);
        }
    }

    private void requireRow(long id) {
        db.sql("INSERT INTO profiles (user_id) SELECT u.id FROM users u WHERE u.id = :id "
                + "AND NOT EXISTS (SELECT 1 FROM profiles p WHERE p.user_id = :id)").param("id", id).update();
    }

    /** The column names above are fixed; none of them come from the request. */
    private void set(long id, String column, Object value) {
        db.sql("UPDATE profiles SET " + column + " = :value, updated_at = CURRENT_TIMESTAMP(6) WHERE user_id = :id")
                .param("value", value).param("id", id).update();
    }

    private static List<String> split(String stored) {
        return stored.isEmpty() ? List.of() : List.of(stored.split(","));
    }

    private static List<Long> ids(String stored) {
        return split(stored).stream().map(Long::valueOf).toList();
    }
}
