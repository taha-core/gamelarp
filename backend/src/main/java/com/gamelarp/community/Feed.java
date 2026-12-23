package com.gamelarp.community;

import com.gamelarp.account.AppUserDetails;
import com.gamelarp.community.People.Visibility;
import com.gamelarp.feature.Feature;
import com.gamelarp.feature.Features;
import java.time.Instant;
import java.util.List;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * What friends and followed players are up to. Something is only written down if the player shared
 * their activity when it happened, and reading it checks again: the stricter of then and now wins.
 */
@RestController
@Feature("community")
public class Feed {
    public record Item(long id, String kind, Player player, String gameSlug, Integer rating, String collection, Instant at) {}

    public record Playing(Player player, String gameSlug) {}

    /** playing only comes with the first page. */
    public record Page(List<Item> items, boolean more, List<Playing> playing) {}

    private record Row(long id, String kind, String gameSlug, Instant createdAt, Integer rating, String collection,
                       String username, String displayName, String avatar, Boolean openProfile) {}

    private record PlayingRow(String gameSlug, String username, String displayName, String avatar, Boolean openProfile) {}

    private static final int PAGE = 20;

    /** The stricter of what was allowed when it happened and what is allowed now. */
    private static final String THEN_AND_NOW = """
            CASE WHEN e.visibility = 'PRIVATE' OR COALESCE(ps.activity_visibility, 'PRIVATE') = 'PRIVATE' THEN 'PRIVATE'
              WHEN e.visibility = 'FRIENDS' OR ps.activity_visibility = 'FRIENDS' THEN 'FRIENDS' ELSE 'PUBLIC' END""";

    /** A friend of the reader's, or somebody they follow, and not muted. */
    private static final String MINE = """
            (EXISTS (SELECT 1 FROM follows w WHERE w.follower_id = :me AND w.followed_id = u.id)
              OR EXISTS (SELECT 1 FROM friendships g WHERE g.accepted_at IS NOT NULL
                AND ((g.low_id = u.id AND g.high_id = :me) OR (g.high_id = u.id AND g.low_id = :me))))
            AND NOT EXISTS (SELECT 1 FROM player_blocks m WHERE m.user_id = :me AND m.other_id = u.id)""";

    private final JdbcClient db;
    private final People people;
    private final Features features;

    public Feed(JdbcClient db, People people, Features features) {
        this.db = db;
        this.people = people;
        this.features = features;
    }

    @GetMapping("/api/me/feed")
    public Page feed(@AuthenticationPrincipal AppUserDetails me, @RequestParam(required = false) Long before) {
        List<Row> rows = db.sql("SELECT e.id, e.kind, e.game_slug, e.created_at, r.rating, c.name AS collection, "
                        + Player.COLUMNS + " FROM feed_events e JOIN users u ON u.id = e.user_id" + Player.JOIN + """
                        LEFT JOIN reviews r ON e.kind = 'REVIEW' AND r.id = e.ref_id AND r.user_id = u.id AND r.is_published = TRUE
                        LEFT JOIN collections c ON e.kind = 'COLLECTION' AND c.id = e.ref_id AND c.user_id = u.id
                        LEFT JOIN playthroughs p ON e.kind = 'COMPLETED' AND p.id = e.ref_id AND p.completed = TRUE
                        LEFT JOIN library_entries le ON le.id = p.entry_id AND le.removed_at IS NULL
                        WHERE e.id < :before AND u.id <> :me AND """ + " " + MINE
                        + " AND " + People.VISIBLE.formatted(THEN_AND_NOW)
                        + " AND (le.id IS NOT NULL OR r.id IS NOT NULL OR (c.id IS NOT NULL AND " + People.VISIBLE.formatted("c.visibility") + "))"
                        + " ORDER BY e.id DESC LIMIT " + (PAGE + 1))
                .param("me", me.getId()).param("before", before == null ? Long.MAX_VALUE : before)
                .query(Row.class).list();
        return new Page(rows.stream().limit(PAGE)
                .map(r -> new Item(r.id(), r.kind(), Player.of(r.username(), r.displayName(), r.avatar(), r.openProfile()),
                        r.gameSlug(), r.rating(), r.collection(), r.createdAt()))
                .toList(), rows.size() > PAGE, before == null ? playing(me.getId()) : List.of());
    }

    /** Games they have as "currently playing", if they share their games. */
    private List<Playing> playing(long me) {
        return db.sql("SELECT le.game_slug, " + Player.COLUMNS + " FROM library_entries le JOIN users u ON u.id = le.user_id"
                        + Player.JOIN + "WHERE le.status = 'CURRENTLY_PLAYING' AND le.removed_at IS NULL AND u.id <> :me AND " + MINE
                        + " AND " + People.VISIBLE.formatted("COALESCE(ps.collection_visibility, 'PRIVATE')")
                        + " ORDER BY le.updated_at DESC LIMIT 24")
                .param("me", me).query(PlayingRow.class).list().stream()
                .map(r -> new Playing(Player.of(r.username(), r.displayName(), r.avatar(), r.openProfile()), r.gameSlug()))
                .toList();
    }

    @EventListener
    public void completed(GameCompleted e) {
        record(e.userId(), "COMPLETED", "completed:" + e.gameSlug() + ":" + e.run(), e.gameSlug(), e.playthroughId(), "PUBLIC");
    }

    @EventListener
    public void opened(CollectionOpened e) {
        record(e.userId(), "COLLECTION", "collection:" + e.collectionId(), null, e.collectionId(), e.visibility());
    }

    /** Once per key: finishing, undoing and finishing again is one piece of news. */
    public void record(long userId, String kind, String key, String slug, long ref, String atMost) {
        Visibility activity = features.on("community") ? people.setting(userId, "activity") : Visibility.PRIVATE;
        if (activity == Visibility.PRIVATE) {
            return;
        }
        String visibility = activity == Visibility.FRIENDS || atMost.equals("FRIENDS") ? "FRIENDS" : "PUBLIC";
        int known = db.sql("UPDATE feed_events SET ref_id = ? WHERE user_id = ? AND dedupe_key = ?").params(ref, userId, key).update();
        if (known == 0 && db.sql("SELECT COUNT(*) FROM feed_events WHERE user_id = ? AND dedupe_key = ?").params(userId, key)
                .query(Integer.class).single() == 0) {
            db.sql("INSERT INTO feed_events (user_id, kind, dedupe_key, game_slug, ref_id, visibility) VALUES (?, ?, ?, ?, ?, ?)")
                    .params(userId, kind, key, slug, ref, visibility).update();
        }
    }
}
