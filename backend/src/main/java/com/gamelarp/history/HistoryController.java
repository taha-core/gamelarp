package com.gamelarp.history;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.gamelarp.account.AppUserDetails;
import com.gamelarp.feature.Feature;
import com.gamelarp.history.RecapService.Recap;
import com.gamelarp.history.RecapService.Share;
import java.time.Instant;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * What happened in the player's library, and their year. The overview's numbers are worked out by
 * the site from /api/library and /api/library/sessions (src/lib/overview.ts).
 */
@RestController
@Feature("history")
@RequestMapping("/api/me")
public class HistoryController {
    private static final int PAGE = 30;

    public record Event(long id, String gameSlug, String kind, String detail, Instant createdAt) {}

    public record ShareRequest(int year, List<String> parts) {}

    private final RecapService recaps;
    private final JdbcClient db;

    public HistoryController(RecapService recaps, JdbcClient db) {
        this.recaps = recaps;
        this.db = db;
    }

    /** The newest events, or the ones before an id for the next page. */
    @GetMapping("/events")
    public List<Event> events(@RequestParam(defaultValue = "9223372036854775807") long before,
                              @AuthenticationPrincipal AppUserDetails me) {
        return db.sql("SELECT id, game_slug, kind, detail, created_at FROM library_events WHERE user_id = ? AND id < ? "
                + "ORDER BY id DESC LIMIT " + PAGE).params(me.getId(), before).query(Event.class).list();
    }

    @GetMapping("/recap")
    public Recap recap(@RequestParam int year, @AuthenticationPrincipal AppUserDetails me) {
        requireYear(year);
        return recaps.recap(me.getId(), year);
    }

    /** Exactly what the shared page will say, before it exists. */
    @PostMapping("/recap/preview")
    public ObjectNode preview(@RequestBody ShareRequest request, @AuthenticationPrincipal AppUserDetails me) {
        requireYear(request.year());
        return recaps.preview(me.getId(), request.year(), parts(request));
    }

    @GetMapping("/recap/share")
    public ResponseEntity<Share> shared(@AuthenticationPrincipal AppUserDetails me) {
        Share share = recaps.shared(me.getId());
        return share == null ? ResponseEntity.noContent().build() : ResponseEntity.ok(share);
    }

    @PostMapping("/recap/share")
    public Share share(@RequestBody ShareRequest request, @AuthenticationPrincipal AppUserDetails me) {
        requireYear(request.year());
        if (parts(request).stream().allMatch("name"::equals)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Pick at least one part of your year to share.");
        }
        return recaps.share(me.getId(), request.year(), parts(request));
    }

    @DeleteMapping("/recap/share")
    public ResponseEntity<Void> unshare(@AuthenticationPrincipal AppUserDetails me) {
        recaps.unshare(me.getId());
        return ResponseEntity.noContent().build();
    }

    private static List<String> parts(ShareRequest request) {
        return request.parts() == null ? List.of() : request.parts();
    }

    private static void requireYear(int year) {
        if (year < 1970 || year > 2200) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Pick a year.");
        }
    }
}
