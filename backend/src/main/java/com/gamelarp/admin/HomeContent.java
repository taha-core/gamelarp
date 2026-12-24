package com.gamelarp.admin;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.gamelarp.account.AppUserDetails;
import com.gamelarp.catalog.GameCatalog;
import com.gamelarp.feature.Feature;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * The home page's lists, the notice above every page, and GET /api/catalog, through which the site
 * gets them together with every change to the catalog since it was built.
 */
@RestController
public class HomeContent {
    /** Longest first: how many games each list may hold. */
    private static final Map<String, Integer> SIZES = new LinkedHashMap<>(Map.of("featured", 8, "freshDrops", 24, "trending", 24));
    static final Set<String> LISTS = SIZES.keySet();
    /** The sections of the home page that can be left out. The opening scene always stays. */
    private static final Set<String> SECTIONS = Set.of("wall", "fresh", "top", "start", "lanes", "picks", "cast", "spill");

    public record Home(List<String> featured, List<String> freshDrops, List<String> trending, List<String> hidden) {}

    public record Announcement(long id, String text, String link, Instant startsAt, Instant endsAt) {}

    public record NewAnnouncement(
            @NotBlank(message = TEXT) @Size(max = 200, message = TEXT) String text,
            @Size(max = 200) @Pattern(regexp = "|/[^/\\\\].*|https://.+", message = "Use a page of this site, like /library, or an https address.") String link,
            @NotNull(message = "Say when it starts.") Instant startsAt, @NotNull(message = "Say when it ends.") Instant endsAt) {
        static final String TEXT = "Write 1 to 200 characters.";
    }

    private final CatalogAdmin admin;
    private final GameCatalog catalog;
    private final ObjectMapper mapper;
    private final JdbcClient db;
    private final Audit audit;

    public HomeContent(CatalogAdmin admin, GameCatalog catalog, ObjectMapper mapper, JdbcClient db, Audit audit) {
        this.admin = admin;
        this.catalog = catalog;
        this.mapper = mapper;
        this.db = db;
        this.audit = audit;
    }

    /**
     * What changed since the site was built. Stays on when the admin area is switched off: hiding
     * the tools must not take published games away.
     */
    @GetMapping("/api/catalog")
    public ResponseEntity<String> changes() {
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        List<Announcement> live = db.sql("SELECT id, text, link, starts_at, ends_at FROM announcements WHERE starts_at <= :now AND ends_at > :now "
                + "ORDER BY starts_at DESC LIMIT 1").param("now", now).query(Announcement.class).list();
        String notice = live.isEmpty() ? "null" : mapper.valueToTree(live.getFirst()).toString();
        String overlay = admin.overlay();
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON).cacheControl(CacheControl.noCache())
                .eTag(admin.version() + "-" + Integer.toHexString(notice.hashCode()))
                .body(overlay.substring(0, overlay.length() - 1) + ",\"announcement\":" + notice + "}");
    }

    @Feature("admin")
    @GetMapping("/api/admin/home")
    public JsonNode home() {
        return admin.home();
    }

    @Feature("admin")
    @Transactional
    @PutMapping("/api/admin/home")
    public JsonNode save(@AuthenticationPrincipal AppUserDetails me, @RequestBody Home home) {
        ObjectNode out = mapper.createObjectNode();
        Map<String, List<String>> lists = new LinkedHashMap<>();
        lists.put("featured", home.featured());
        lists.put("freshDrops", home.freshDrops());
        lists.put("trending", home.trending());
        lists.forEach((name, slugs) -> {
            if (slugs == null) {
                return; // Stays as the site was built.
            }
            List<String> known = slugs.stream().filter(catalog::isPublished).distinct().toList();
            if (known.isEmpty() || known.size() != slugs.size() || known.size() > SIZES.get(name)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Each list needs 1 to " + SIZES.get(name) + " different games that players can find.");
            }
            known.forEach(out.putArray(name)::add);
        });
        if (home.hidden() != null) {
            if (!SECTIONS.containsAll(home.hidden())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "There is no such section.");
            }
            home.hidden().stream().distinct().forEach(out.putArray("hidden")::add);
        }
        admin.saveHome(me.getId(), out);
        return out;
    }

    // --- Announcements ---------------------------------------------------------------------------

    @Feature("admin")
    @GetMapping("/api/admin/announcements")
    public List<Announcement> announcements() {
        return db.sql("SELECT id, text, link, starts_at, ends_at FROM announcements ORDER BY starts_at DESC LIMIT 50").query(Announcement.class).list();
    }

    @Feature("admin")
    @PostMapping("/api/admin/announcements")
    public List<Announcement> announce(@AuthenticationPrincipal AppUserDetails me, @Valid @RequestBody NewAnnouncement request) {
        if (!request.endsAt().isAfter(request.startsAt()) || request.endsAt().isBefore(Instant.now())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The end has to come after the start, and after now.");
        }
        db.sql("INSERT INTO announcements (text, link, starts_at, ends_at) VALUES (?, ?, ?, ?)")
                .params(request.text().strip(), request.link() == null || request.link().isBlank() ? null : request.link().strip(),
                        LocalDateTime.ofInstant(request.startsAt(), ZoneOffset.UTC), LocalDateTime.ofInstant(request.endsAt(), ZoneOffset.UTC))
                .update();
        audit.log(me.getId(), "ANNOUNCED", "SITE", "announcement", null);
        return announcements();
    }

    @Feature("admin")
    @DeleteMapping("/api/admin/announcements/{id}")
    public List<Announcement> withdraw(@AuthenticationPrincipal AppUserDetails me, @PathVariable long id) {
        if (db.sql("DELETE FROM announcements WHERE id = ?").param(id).update() > 0) {
            audit.log(me.getId(), "ANNOUNCEMENT_REMOVED", "SITE", id, null);
        }
        return announcements();
    }
}
