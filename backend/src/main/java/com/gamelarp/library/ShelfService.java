package com.gamelarp.library;

import static com.gamelarp.library.LibraryService.cleanNotes;
import static com.gamelarp.library.LibraryService.error;

import com.gamelarp.catalog.GameCatalog;
import com.gamelarp.community.CollectionOpened;
import com.gamelarp.web.Tokens;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * How a player sorts their games: favourites, wishlist, what they own, tags and collections. None
 * of it touches progress, and a game doesn't have to be in the library for it.
 */
@Service
@Transactional
public class ShelfService {
    static final int MAX_TAGS = 100;
    static final int MAX_COLLECTIONS = 100;

    /** owned is null while the player hasn't said. */
    public record Mark(String gameSlug, boolean favourite, boolean wishlist, Boolean owned) {}

    public record Tag(long id, String name, List<String> games) {}

    public record Collection(long id, String name, String description, String coverSlug, String visibility,
                             String shareToken, Instant createdAt, Instant updatedAt, List<String> games) {}

    public record Shelf(List<Mark> marks, List<Tag> tags, List<Collection> collections) {}

    /** A game the player just removed from the library is hidden everywhere until Undo. */
    private static final String NOT_REMOVED = " AND NOT EXISTS (SELECT 1 FROM library_entries e "
            + "WHERE e.user_id = ? AND e.game_slug = i.game_slug AND e.removed_at IS NOT NULL) ";

    private final JdbcClient db;
    private final GameCatalog catalog;
    private final ApplicationEventPublisher events;

    public ShelfService(JdbcClient db, GameCatalog catalog, ApplicationEventPublisher events) {
        this.db = db;
        this.catalog = catalog;
        this.events = events;
    }

    /** Everything at once, in five queries. */
    public Shelf shelf(long userId) {
        List<Mark> marks = db.sql("SELECT game_slug, favourite, wishlist, owned FROM game_marks WHERE user_id = ? "
                        + "AND (favourite = TRUE OR wishlist = TRUE OR owned IS NOT NULL) ORDER BY updated_at DESC")
                .param(userId).query(Mark.class).list();
        Map<Long, List<String>> tagged = grouped("SELECT i.tag_id, i.game_slug FROM game_tags i JOIN tags t ON t.id = i.tag_id "
                + "WHERE t.user_id = ?" + NOT_REMOVED, userId);
        List<Tag> tags = db.sql("SELECT id, name FROM tags WHERE user_id = ? ORDER BY name").param(userId)
                .query((rs, n) -> new Tag(rs.getLong(1), rs.getString(2), tagged.getOrDefault(rs.getLong(1), List.of()))).list();
        return new Shelf(marks, tags, collections(userId));
    }

    public List<Collection> collections(long userId) {
        Map<Long, List<String>> items = grouped("SELECT i.collection_id, i.game_slug FROM collection_items i "
                + "JOIN collections c ON c.id = i.collection_id WHERE c.user_id = ?" + NOT_REMOVED
                + "ORDER BY i.position, i.added_at", userId);
        return db.sql("SELECT id, name, description, cover_slug, visibility, share_token, created_at, updated_at "
                        + "FROM collections WHERE user_id = ? ORDER BY name")
                .param(userId).query(CollectionRow.class).list().stream()
                .map(c -> new Collection(c.id(), c.name(), c.description(), c.coverSlug(), c.visibility(), c.shareToken(),
                        c.createdAt(), c.updatedAt(), items.getOrDefault(c.id(), List.of())))
                .toList();
    }

    private record CollectionRow(long id, String name, String description, String coverSlug, String visibility,
                                 String shareToken, Instant createdAt, Instant updatedAt) {}

    private Map<Long, List<String>> grouped(String sql, long userId) {
        return db.sql(sql).params(userId, userId)
                .query((rs, n) -> Map.entry(rs.getLong(1), rs.getString(2))).list().stream()
                .collect(Collectors.groupingBy(Map.Entry::getKey, Collectors.mapping(Map.Entry::getValue, Collectors.toList())));
    }

    // --- Marks -----------------------------------------------------------------------------------

    /** A null field is left as it is. owned: "YES", "NO" or "UNKNOWN". */
    public Mark mark(long userId, String slug, Boolean favourite, Boolean wishlist, String owned) {
        requireGame(slug);
        db.sql("INSERT INTO game_marks (user_id, game_slug) SELECT ?, ? FROM (SELECT 1 AS one) x WHERE NOT EXISTS "
                + "(SELECT 1 FROM game_marks m WHERE m.user_id = ? AND m.game_slug = ?)")
                .params(userId, slug, userId, slug).update();
        if (favourite != null) {
            set(userId, slug, "favourite", favourite);
        }
        if (wishlist != null) {
            set(userId, slug, "wishlist", wishlist);
        }
        if (owned != null) {
            set(userId, slug, "owned", switch (owned) {
                case "YES" -> true;
                case "NO" -> false;
                default -> null;
            });
        }
        events.publishEvent(new LibraryChanged(userId, slug));
        return db.sql("SELECT game_slug, favourite, wishlist, owned FROM game_marks WHERE user_id = ? AND game_slug = ?")
                .params(userId, slug).query(Mark.class).single();
    }

    private void set(long userId, String slug, String column, Boolean value) {
        db.sql("UPDATE game_marks SET " + column + " = ?, updated_at = CURRENT_TIMESTAMP(6) WHERE user_id = ? AND game_slug = ?")
                .params(value, userId, slug).update();
    }

    // --- Tags ------------------------------------------------------------------------------------

    /** Finds the tag with this name, ignoring case, or makes it. */
    public long tag(long userId, String name) {
        String clean = cleanName(name, 30, "A tag");
        return tagId(userId, clean).orElseGet(() -> {
            requireRoom("tags", userId, MAX_TAGS);
            db.sql("INSERT INTO tags (user_id, name) VALUES (?, ?)").params(userId, clean).update();
            return tagId(userId, clean).orElseThrow();
        });
    }

    private java.util.Optional<Long> tagId(long userId, String name) {
        return db.sql("SELECT id FROM tags WHERE user_id = ? AND LOWER(name) = LOWER(?)").params(userId, name)
                .query(Long.class).optional();
    }

    public void renameTag(long userId, long id, String name) {
        String clean = cleanName(name, 30, "A tag");
        tagId(userId, clean).filter(other -> other != id).ifPresent(other -> {
            throw error(HttpStatus.CONFLICT, "You already have a tag called " + clean + ". Merge them instead.");
        });
        require(db.sql("UPDATE tags SET name = ? WHERE id = ? AND user_id = ?").params(clean, id, userId).update(), "tag");
    }

    /** Moves every game from one tag to the other and deletes the first. */
    public void mergeTags(long userId, long from, long into) {
        requireTag(userId, from);
        requireTag(userId, into);
        if (from == into) {
            throw error(HttpStatus.BAD_REQUEST, "Pick two different tags.");
        }
        db.sql("INSERT INTO game_tags (tag_id, game_slug) SELECT ?, a.game_slug FROM game_tags a WHERE a.tag_id = ? "
                + "AND a.game_slug NOT IN (SELECT b.game_slug FROM game_tags b WHERE b.tag_id = ?)")
                .params(into, from, into).update();
        deleteTag(userId, from);
    }

    /** The games keep everything but the tag. */
    public void deleteTag(long userId, long id) {
        require(db.sql("DELETE FROM tags WHERE id = ? AND user_id = ?").params(id, userId).update(), "tag");
    }

    public void setTagged(long userId, long tagId, String slug, boolean tagged) {
        requireTag(userId, tagId);
        requireGame(slug);
        db.sql("DELETE FROM game_tags WHERE tag_id = ? AND game_slug = ?").params(tagId, slug).update();
        if (tagged) {
            db.sql("INSERT INTO game_tags (tag_id, game_slug) VALUES (?, ?)").params(tagId, slug).update();
        }
    }

    private void requireTag(long userId, long id) {
        require(db.sql("SELECT COUNT(*) FROM tags WHERE id = ? AND user_id = ?").params(id, userId)
                .query(Integer.class).single(), "tag");
    }

    // --- Collections -----------------------------------------------------------------------------

    public long createCollection(long userId, String name, String description, String visibility) {
        requireRoom("collections", userId, MAX_COLLECTIONS);
        String clean = cleanName(name, 60, "A collection");
        String who = visibility != null ? visibility
                : db.sql("SELECT collection_visibility FROM user_settings WHERE user_id = ?").param(userId)
                        .query(String.class).optional().orElse("PRIVATE");
        var key = new org.springframework.jdbc.support.GeneratedKeyHolder();
        db.sql("INSERT INTO collections (user_id, name, description, visibility) VALUES (?, ?, ?, ?)")
                .params(userId, clean, cleanNotes(description), who).update(key, "id");
        long id = key.getKey().longValue();
        opened(userId, id, who);
        return id;
    }

    /** A null field is left as it is; "" clears the description or the cover. */
    public void updateCollection(long userId, long id, String name, String description, String coverSlug, String visibility) {
        requireCollection(userId, id);
        if (name != null) {
            setCollection(id, "name", cleanName(name, 60, "A collection"));
        }
        if (description != null) {
            setCollection(id, "description", cleanNotes(description));
        }
        if (coverSlug != null) {
            setCollection(id, "cover_slug", cleanNotes(coverSlug));
        }
        if (visibility != null) {
            setCollection(id, "visibility", visibility);
            if (visibility.equals("PRIVATE")) {
                // Private means private: a link sent earlier stops working for good.
                setCollection(id, "share_token", null);
            }
            opened(userId, id, visibility);
        }
        touch(id);
    }

    private void opened(long userId, long id, String visibility) {
        if (!visibility.equals("PRIVATE")) {
            events.publishEvent(new CollectionOpened(userId, id, visibility));
        }
    }

    private void setCollection(long id, String column, String value) {
        db.sql("UPDATE collections SET " + column + " = ? WHERE id = ?").params(value, id).update();
    }

    public void deleteCollection(long userId, long id) {
        require(db.sql("DELETE FROM collections WHERE id = ? AND user_id = ?").params(id, userId).update(), "collection");
    }

    public void addToCollection(long userId, long id, String slug) {
        requireCollection(userId, id);
        requireGame(slug);
        db.sql("INSERT INTO collection_items (collection_id, game_slug, position) "
                        + "SELECT ?, ?, (SELECT COALESCE(MAX(p.position), 0) + 1 FROM collection_items p WHERE p.collection_id = ?) "
                        + "FROM (SELECT 1 AS one) x WHERE NOT EXISTS "
                        + "(SELECT 1 FROM collection_items i WHERE i.collection_id = ? AND i.game_slug = ?)")
                .params(id, slug, id, id, slug).update();
        touch(id);
    }

    public void removeFromCollection(long userId, long id, String slug) {
        requireCollection(userId, id);
        db.sql("DELETE FROM collection_items WHERE collection_id = ? AND game_slug = ?").params(id, slug).update();
        touch(id);
    }

    /** Puts the games in this order. Games the list doesn't name (added in another tab) go last. */
    public void order(long userId, long id, List<String> slugs) {
        requireCollection(userId, id);
        List<String> now = db.sql("SELECT game_slug FROM collection_items WHERE collection_id = ? ORDER BY position, added_at")
                .param(id).query(String.class).list();
        LinkedHashSet<String> order = new LinkedHashSet<>(slugs);
        order.retainAll(now);
        order.addAll(now);
        int position = 1;
        for (String slug : new ArrayList<>(order)) {
            db.sql("UPDATE collection_items SET position = ? WHERE collection_id = ? AND game_slug = ?")
                    .params(position++, id, slug).update();
        }
        touch(id);
    }

    /** Makes a link that opens this collection for anyone who has it, or takes it back. */
    public void share(long userId, long id, boolean shared) {
        requireCollection(userId, id);
        setCollection(id, "share_token", shared ? Tokens.random() : null);
    }

    private void touch(long id) {
        db.sql("UPDATE collections SET updated_at = CURRENT_TIMESTAMP(6) WHERE id = ?").param(id).update();
    }

    private void requireCollection(long userId, long id) {
        require(db.sql("SELECT COUNT(*) FROM collections WHERE id = ? AND user_id = ?").params(id, userId)
                .query(Integer.class).single(), "collection");
    }

    // --- Shared ----------------------------------------------------------------------------------

    private void requireGame(String slug) {
        if (!catalog.contains(slug)) {
            throw error(HttpStatus.NOT_FOUND, "There is no game called \"" + slug + "\".");
        }
    }

    private void requireRoom(String table, long userId, int max) {
        if (db.sql("SELECT COUNT(*) FROM " + table + " WHERE user_id = ?").param(userId).query(Integer.class).single() >= max) {
            throw error(HttpStatus.CONFLICT, "You can have up to " + max + " " + table + ". Delete one first.");
        }
    }

    private static String cleanName(String name, int max, String what) {
        String clean = name == null ? "" : name.strip().replaceAll("\\s+", " ");
        if (clean.isEmpty() || clean.length() > max) {
            throw error(HttpStatus.BAD_REQUEST, what + " needs a name of 1 to " + max + " characters.");
        }
        return clean;
    }

    private static void require(int rows, String what) {
        if (rows == 0) {
            throw error(HttpStatus.NOT_FOUND, "That " + what + " is gone.");
        }
    }
}
