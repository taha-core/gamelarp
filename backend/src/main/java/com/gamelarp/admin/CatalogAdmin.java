package com.gamelarp.admin;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.gamelarp.catalog.GameCatalog;
import com.gamelarp.media.MediaStore;
import com.gamelarp.web.Tokens;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.springframework.context.SmartLifecycle;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.server.ResponseStatusException;

/**
 * The catalog is catalog.json with the rows of catalog_games laid over it. The file is never
 * changed here, and a newer file never undoes a row, so edits and archived games survive updates.
 * A game's slug is what players' rows point at; renaming moves those along and keeps the old
 * address working (slug_aliases).
 */
@Service
public class CatalogAdmin implements SmartLifecycle {
    public enum State { DRAFT, PUBLISHED, ARCHIVED }

    record Row(String slug, State state, String content, String draft, int revision, Instant updatedAt) {}

    public record Listed(String slug, String title, State state, boolean bundled, boolean unpublishedChanges, Instant updatedAt) {}

    /** game: what players see, draft: what waits to be published. Either can be missing. */
    public record Opened(String slug, State state, boolean bundled, int revision, JsonNode game, JsonNode draft, Map<String, Integer> uses,
                         List<String> relatedIn, List<String> oldSlugs) {}

    /** Every table with a game in it. AdminTest compares this list with the database. */
    public static final List<String> TABLES = List.of("library_entries", "library_events", "game_marks", "game_tags", "collection_items",
            "reviews", "pick_feedback", "feed_events", "threads", "listings", "game_achievements", "provider_games",
            "connection_games", "offers", "price_alerts", "alert_state");
    private static final Map<String, String> USES = usesOf();
    private static final Pattern SLUG = Pattern.compile("[a-z0-9]+(-[a-z0-9]+)*");
    private static final Pattern UPLOAD = Pattern.compile("/media/([A-Za-z0-9_-]+\\.jpg)");

    private final JdbcClient db;
    private final ObjectMapper mapper;
    private final GameCatalog catalog;
    private final GameCheck check;
    private final Audit audit;
    private volatile String overlay;
    private volatile String version;
    /** What the tables looked like when they were read. */
    private volatile String stamp;

    public CatalogAdmin(JdbcClient db, ObjectMapper mapper, GameCatalog catalog, GameCheck check, Audit audit) {
        this.db = db;
        this.mapper = mapper;
        this.catalog = catalog;
        this.check = check;
        this.audit = audit;
    }

    private static Map<String, String> usesOf() {
        Map<String, String> uses = new LinkedHashMap<>();
        uses.put("library_entries", "libraries");
        uses.put("game_marks", "favourites and wishlists");
        uses.put("collection_items", "collections");
        uses.put("reviews", "reviews");
        uses.put("threads", "discussions");
        uses.put("listings", "partner listings");
        uses.put("game_achievements", "achievements");
        uses.put("price_alerts", "price alerts");
        return uses;
    }

    // --- What everybody gets ---------------------------------------------------------------------

    /** Once everything is set up (a practice start without a database ends there, see the Dockerfile) and before the first request. */
    @Override
    public void start() {
        reload();
    }

    @Override
    public void stop() {}

    @Override
    public boolean isRunning() {
        return overlay != null;
    }

    @Override
    public int getPhase() {
        return 0;
    }

    /** Lays the rows over the file, for the API and for GET /api/catalog. */
    public synchronized void reload() {
        // Before the rows: a change in between is then noticed by the next refresh.
        stamp = stamp();
        Map<String, JsonNode> all = new LinkedHashMap<>(catalog.bundledGames());
        Set<String> hidden = new HashSet<>();
        ObjectNode out = mapper.createObjectNode();
        ArrayNode games = out.putArray("games");
        ArrayNode archived = out.putArray("archived");
        for (Row row : db.sql("SELECT slug, state, content, draft, revision, updated_at FROM catalog_games ORDER BY slug").query(Row.class).list()) {
            if (row.content() != null) {
                JsonNode game = read(row.content());
                all.put(row.slug(), game);
                games.add(game);
            }
            if (row.state() == State.ARCHIVED) {
                hidden.add(row.slug());
                archived.add(row.slug());
            } else if (row.state() == State.DRAFT) {
                all.remove(row.slug());
            }
        }
        ObjectNode moved = out.putObject("moved");
        Map<String, String> aliases = aliases();
        aliases.forEach((old, slug) -> {
            all.remove(old);
            moved.put(old, slug);
        });
        Map<String, JsonNode> published = new LinkedHashMap<>(all);
        published.keySet().removeAll(hidden);
        out.set("home", home());
        catalog.overlay(all, published, aliases);
        overlay = out.toString();
        version = Tokens.hash(overlay).substring(0, 16);
    }

    /** Reads the rows again if another copy of the server changed them. */
    @Scheduled(fixedDelay = 30_000, initialDelay = 30_000)
    public void refresh() {
        if (!stamp().equals(stamp)) {
            reload();
        }
    }

    private String stamp() {
        return db.sql("SELECT CONCAT_WS('|', (SELECT COUNT(*) FROM catalog_games), (SELECT MAX(updated_at) FROM catalog_games), "
                + "(SELECT COUNT(*) FROM slug_aliases), (SELECT MAX(updated_at) FROM site_content))").query(String.class).single();
    }

    public String overlay() {
        return overlay;
    }

    public String version() {
        return version;
    }

    private Map<String, String> aliases() {
        Map<String, String> aliases = new LinkedHashMap<>();
        db.sql("SELECT old_slug, slug FROM slug_aliases ORDER BY old_slug").query((rs, n) -> aliases.put(rs.getString(1), rs.getString(2))).list();
        return aliases;
    }

    JsonNode home() {
        return db.sql("SELECT content FROM site_content WHERE name = 'home'").query(String.class).optional().map(this::read)
                .orElseGet(mapper::nullNode);
    }

    void saveHome(long actor, JsonNode home) {
        if (db.sql("UPDATE site_content SET content = ?, updated_at = CURRENT_TIMESTAMP(6) WHERE name = 'home'").param(home.toString()).update() == 0) {
            db.sql("INSERT INTO site_content (name, content) VALUES ('home', ?)").param(home.toString()).update();
        }
        audit.log(actor, "HOME_CHANGED", "SITE", "home", null);
        reloadAfterCommit();
    }

    // --- The admin's list ------------------------------------------------------------------------

    public List<Listed> list() {
        Map<String, Row> rows = new LinkedHashMap<>();
        db.sql("SELECT slug, state, content, draft, revision, updated_at FROM catalog_games").query(Row.class).list()
                .forEach(row -> rows.put(row.slug(), row));
        Set<String> slugs = new java.util.TreeSet<>(catalog.bundledGames().keySet());
        slugs.addAll(rows.keySet());
        slugs.removeAll(aliases().keySet());
        List<Listed> list = new ArrayList<>();
        for (String slug : slugs) {
            Row row = rows.get(slug);
            JsonNode game = current(slug, row);
            if (game == null) {
                game = read(row.draft());
            }
            list.add(new Listed(slug, game.path("title").asText(), row == null ? State.PUBLISHED : row.state(),
                    catalog.bundledGames().containsKey(slug), row != null && row.draft() != null, row == null ? null : row.updatedAt()));
        }
        return list;
    }

    public Opened open(String slug) {
        Row row = row(slug);
        JsonNode game = current(slug, row);
        if (row == null && game == null || aliases().containsKey(slug)) {
            throw gone();
        }
        Map<String, Integer> uses = new LinkedHashMap<>();
        USES.forEach((table, name) -> {
            int count = db.sql("SELECT COUNT(*) FROM " + table + " WHERE game_slug = ?").param(slug).query(Integer.class).single();
            if (count > 0) {
                uses.put(name, count);
            }
        });
        List<String> relatedIn = catalog.published().stream().filter(other -> names(other.path("related")).stream().map(catalog::canonical).toList().contains(slug))
                .map(other -> other.path("title").asText()).toList();
        List<String> old = db.sql("SELECT old_slug FROM slug_aliases WHERE slug = ? ORDER BY old_slug").param(slug).query(String.class).list();
        return new Opened(slug, row == null ? State.PUBLISHED : row.state(), catalog.bundledGames().containsKey(slug),
                row == null ? 0 : row.revision(), game, row == null || row.draft() == null ? null : read(row.draft()), uses, relatedIn, old);
    }

    // --- Changes ---------------------------------------------------------------------------------

    @Transactional
    public Opened create(long actor, String slug, JsonNode game) {
        requireFree(slug);
        db.sql("INSERT INTO catalog_games (slug, state, draft, updated_by) VALUES (?, 'DRAFT', ?, ?)")
                .params(slug, check.clean(slug, game, false).toString(), actor).update();
        audit.log(actor, "GAME_CREATED", "GAME", slug, null);
        return open(slug);
    }

    /** Players see nothing of it until it is published. */
    @Transactional
    public Opened saveDraft(long actor, String slug, int revision, JsonNode game) {
        open(slug);
        String draft = check.clean(slug, game, false).toString();
        if (row(slug) == null) {
            requireRevision(revision == 0 ? 1 : 0);
            db.sql("INSERT INTO catalog_games (slug, state, draft, updated_by) VALUES (?, 'PUBLISHED', ?, ?)").params(slug, draft, actor).update();
        } else {
            requireRevision(change(slug, revision, actor, "draft = ?", draft));
        }
        return open(slug);
    }

    @Transactional
    public Opened publish(long actor, String slug, int revision) {
        Row row = row(slug);
        if (row == null || row.draft() == null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "There is nothing new to publish.");
        }
        String game = check.clean(slug, read(row.draft()), true).toString();
        requireRevision(change(slug, revision, actor, "content = ?, draft = NULL, state = 'PUBLISHED'", game));
        audit.log(actor, "GAME_PUBLISHED", "GAME", slug, null);
        reloadAfterCommit();
        return open(slug);
    }

    @Transactional
    public Opened discardDraft(long actor, String slug, int revision) {
        Row row = row(slug);
        if (row == null || row.draft() == null || row.state() == State.DRAFT) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "There are no unpublished changes to drop.");
        }
        requireRevision(change(slug, revision, actor, "draft = NULL"));
        return open(slug);
    }

    /** Out of every list, but players keep their history and the page still opens for them. */
    @Transactional
    public Opened archive(long actor, String slug, String reason) {
        Opened game = open(slug);
        if (game.revision() == 0) {
            db.sql("INSERT INTO catalog_games (slug, state, updated_by) VALUES (?, 'ARCHIVED', ?)").params(slug, actor).update();
        } else {
            change(slug, game.revision(), actor, "state = 'ARCHIVED'");
        }
        audit.log(actor, "GAME_ARCHIVED", "GAME", slug, Audit.reason(reason));
        reloadAfterCommit();
        return open(slug);
    }

    @Transactional
    public Opened restore(long actor, String slug) {
        Opened game = open(slug);
        if (game.state() != State.ARCHIVED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This game isn't archived.");
        }
        // One that was never published goes back to being a draft.
        change(slug, game.revision(), actor, "state = '" + (game.game() == null ? "DRAFT" : "PUBLISHED") + "'");
        audit.log(actor, "GAME_RESTORED", "GAME", slug, null);
        reloadAfterCommit();
        return open(slug);
    }

    /** For mistakes: a game nobody has anything of. Everything else is archived. */
    @Transactional
    public void delete(long actor, String slug, String typed) {
        Opened game = open(slug);
        if (!slug.equals(typed)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Type the game's address to confirm.");
        }
        if (game.bundled()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This game came with the site, so it can only be archived.");
        }
        if (game.state() == State.PUBLISHED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Archive it first.");
        }
        boolean used = TABLES.stream().anyMatch(table ->
                db.sql("SELECT COUNT(*) FROM " + table + " WHERE game_slug = ?").param(slug).query(Integer.class).single() > 0);
        if (used || !game.relatedIn().isEmpty() || names(home().path("featured")).contains(slug)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Players or other pages still use this game. Keep it archived.");
        }
        db.sql("DELETE FROM catalog_games WHERE slug = ?").param(slug).update();
        db.sql("DELETE FROM slug_aliases WHERE slug = ?").param(slug).update();
        audit.log(actor, "GAME_DELETED", "GAME", slug, null);
        reloadAfterCommit();
    }

    /** A new address. Everything players have moves along, and the old address leads to the new one. */
    @Transactional
    public Opened rename(long actor, String slug, String to) {
        Opened game = open(slug);
        requireFree(to);
        String content = moved(game.game(), to);
        String draft = moved(game.draft(), to);
        db.sql("INSERT INTO catalog_games (slug, state, content, draft, updated_by) VALUES (?, ?, ?, ?, ?)")
                .params(to, game.state().name(), content, draft, actor).update();
        db.sql("DELETE FROM catalog_games WHERE slug = ?").param(slug).update();
        for (String table : TABLES) {
            db.sql("UPDATE " + table + " SET game_slug = ? WHERE game_slug = ?").params(to, slug).update();
        }
        db.sql("UPDATE collections SET cover_slug = ? WHERE cover_slug = ?").params(to, slug).update();
        db.sql("UPDATE slug_aliases SET slug = ? WHERE slug = ?").params(to, slug).update();
        db.sql("INSERT INTO slug_aliases (old_slug, slug) VALUES (?, ?)").params(slug, to).update();
        audit.log(actor, "GAME_RENAMED", "GAME", to, "Was " + slug);
        reloadAfterCommit();
        return open(to);
    }

    private String moved(JsonNode game, String slug) {
        return game == null ? null : ((ObjectNode) game.deepCopy()).put("slug", slug).toString();
    }

    private int change(String slug, int revision, long actor, String set, Object... values) {
        List<Object> params = new ArrayList<>(List.of(values));
        params.addAll(List.of(actor, slug, revision));
        return db.sql("UPDATE catalog_games SET " + set + ", revision = revision + 1, updated_by = ?, updated_at = CURRENT_TIMESTAMP(6) "
                + "WHERE slug = ? AND revision = ?").params(params).update();
    }

    private static void requireRevision(int rows) {
        if (rows == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Somebody else changed this game since you opened it. Open it again first.");
        }
    }

    private void requireFree(String slug) {
        if (slug == null || slug.length() > 80 || !SLUG.matcher(slug).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Use small letters, numbers and single hyphens for the address.");
        }
        if (catalog.bundledGames().containsKey(slug) || row(slug) != null || aliases().containsKey(slug)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "That address is taken, or used to lead to another game.");
        }
    }

    /** What players see of a game now, or null for one that was never published. */
    private JsonNode current(String slug, Row row) {
        return row != null && row.content() != null ? read(row.content()) : catalog.bundledGames().get(slug);
    }

    private Row row(String slug) {
        return db.sql("SELECT slug, state, content, draft, revision, updated_at FROM catalog_games WHERE slug = ?").param(slug)
                .query(Row.class).optional().orElse(null);
    }

    private void reloadAfterCommit() {
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                reload();
            }
        });
    }

    static List<String> names(JsonNode list) {
        List<String> names = new ArrayList<>();
        list.forEach(name -> names.add(name.asText()));
        return names;
    }

    private JsonNode read(String json) {
        try {
            return mapper.readTree(json);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("A stored game can't be read", e);
        }
    }

    private static ResponseStatusException gone() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "There is no such game.");
    }

    // --- The next build --------------------------------------------------------------------------

    /**
     * A ZIP to unpack over the source folder: catalog.json with everything that is published, and
     * the uploaded pictures it shows. Drafts, archived games, people and settings stay out.
     */
    public byte[] export(MediaStore media) {
        // Where each one goes in the project, and which upload it is.
        Map<String, String> pictures = new LinkedHashMap<>();
        ObjectNode out = catalog.bundled().deepCopy();
        ArrayNode games = mapper.createArrayNode();
        Set<String> live = new HashSet<>();
        catalog.published().forEach(game -> live.add(game.path("slug").asText()));
        Map<String, String> aliases = aliases();
        for (JsonNode game : catalog.published()) {
            ObjectNode copy = game.deepCopy();
            takePictures(copy, pictures);
            relink(copy, "related", aliases, live);
            games.add(copy);
        }
        out.set("games", games);
        JsonNode home = home();
        for (String list : HomeContent.LISTS) {
            if (home.path(list).isArray()) {
                out.set(list, home.get(list).deepCopy());
            }
            relink(out, list, aliases, live);
        }
        out.path("quickPicks").forEach(group -> relink((ObjectNode) group, "games", aliases, live));
        if (home.path("hidden").isArray()) {
            out.set("hidden", home.get("hidden"));
        }
        if (!aliases.isEmpty()) {
            aliases.forEach(out.putObject("moved")::put);
        }
        var bytes = new ByteArrayOutputStream();
        try (var zip = new ZipOutputStream(bytes)) {
            put(zip, "src/data/catalog.json", (mapper.writerWithDefaultPrettyPrinter().writeValueAsString(out) + "\n").getBytes(StandardCharsets.UTF_8));
            for (var picture : pictures.entrySet()) {
                byte[] content = media.content(picture.getValue()).orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT,
                        "An uploaded picture is gone. Upload it again: " + picture.getKey()));
                put(zip, "backend/src/main/resources/public" + picture.getKey(), content);
            }
            put(zip, "READ ME.txt", """
                    The published catalog of this GameLarp, for the next build.

                    1. Unpack this over the project folder. It replaces src/data/catalog.json and adds pictures.
                    2. Run: node scripts/make-art.mjs   (small copies of new pictures and the page colours)
                    3. Look at the changes with git diff, then build as usual.
                    """.getBytes(StandardCharsets.UTF_8));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return bytes.toByteArray();
    }

    private static void put(ZipOutputStream zip, String name, byte[] content) throws IOException {
        zip.putNextEntry(new ZipEntry(name));
        zip.write(content);
        zip.closeEntry();
    }

    /** Uploads get the names the build's scripts expect: cover.jpg, hero.jpg, screenshot-07.jpg. */
    private static void takePictures(ObjectNode game, Map<String, String> pictures) {
        String folder = "/images/" + game.path("slug").asText() + "/";
        for (var art : Map.of("coverUrl", "cover.jpg", "heroUrl", "hero.jpg").entrySet()) {
            var upload = UPLOAD.matcher(game.path(art.getKey()).asText(""));
            if (upload.matches()) {
                pictures.put(folder + art.getValue(), upload.group(1));
                game.put(art.getKey(), folder + art.getValue());
            }
        }
        List<String> shots = names(game.path("screenshots"));
        ArrayNode renamed = game.putArray("screenshots");
        int next = 1;
        for (String shot : shots) {
            var upload = UPLOAD.matcher(shot);
            if (upload.matches()) {
                String name;
                do {
                    name = folder + "screenshot-%02d.jpg".formatted(next++);
                } while (shots.contains(name));
                pictures.put(name, upload.group(1));
                renamed.add(name);
            } else {
                renamed.add(shot);
            }
        }
    }

    private static void relink(ObjectNode node, String field, Map<String, String> aliases, Set<String> live) {
        if (node.path(field).isArray()) {
            List<String> slugs = names(node.path(field)).stream().map(slug -> aliases.getOrDefault(slug, slug)).filter(live::contains).distinct().toList();
            slugs.forEach(node.putArray(field)::add);
        }
    }
}
