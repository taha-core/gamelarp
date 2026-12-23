package com.gamelarp.connect;

import com.gamelarp.account.AppUserDetails;
import com.gamelarp.admin.Audit;
import com.gamelarp.catalog.GameCatalog;
import com.gamelarp.feature.Feature;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** Titles from connected accounts that only look like a game here. Staff say what they are. */
@RestController
@Feature("connections")
@RequestMapping("/api/admin/matches")
public class MatchController {
    /** gameSlug: the game it looks like while in REVIEW, and the one it is once MATCHED. */
    public record Item(String provider, String externalId, String title, String gameSlug, String state, Instant updatedAt) {}

    public record Decision(String provider, String externalId, String state, String gameSlug) {}

    private final JdbcClient db;
    private final GameCatalog catalog;
    private final Audit audit;

    public MatchController(JdbcClient db, GameCatalog catalog, Audit audit) {
        this.db = db;
        this.catalog = catalog;
        this.audit = audit;
    }

    @GetMapping
    public List<Item> list(@RequestParam(defaultValue = "false") boolean done, @RequestParam(defaultValue = "1") int page) {
        return db.sql("SELECT provider, external_id, title, game_slug, state, updated_at FROM provider_games WHERE state "
                + (done ? "<>" : "=") + " 'REVIEW' ORDER BY " + (done ? "updated_at DESC" : "title") + ", external_id LIMIT 50 OFFSET ?")
                .param(Math.max(0, page - 1) * 50).query(Item.class).list();
    }

    @GetMapping("/count")
    public Map<String, Integer> waiting() {
        return Map.of("review", db.sql("SELECT COUNT(*) FROM provider_games WHERE state = 'REVIEW'").query(Integer.class).single());
    }

    /** Players get a matched game with their next sync. */
    @PostMapping
    @Transactional
    public Item decide(@AuthenticationPrincipal AppUserDetails me, @RequestBody Decision decision) {
        boolean matched = "MATCHED".equals(decision.state());
        if (!matched && !"IGNORED".equals(decision.state())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Say which game it is, or that it isn't here.");
        }
        String slug = matched ? catalog.canonical(String.valueOf(decision.gameSlug())) : null;
        if (matched && !catalog.contains(slug)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Pick a game from the list.");
        }
        int found = db.sql("UPDATE provider_games SET state = ?, game_slug = ?, updated_at = CURRENT_TIMESTAMP(6) WHERE provider = ? AND external_id = ?")
                .params(decision.state(), slug, decision.provider(), decision.externalId()).update();
        if (found == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "That title is gone.");
        }
        // Counts as new again, in case it stood for another game before.
        db.sql("DELETE FROM connection_games WHERE external_id = ? AND connection_id IN (SELECT id FROM connections WHERE provider = ?)")
                .params(decision.externalId(), decision.provider()).update();
        audit.log(me.getId(), matched ? "TITLE_MATCHED" : "TITLE_IGNORED", decision.provider(), decision.externalId(), slug);
        return db.sql("SELECT provider, external_id, title, game_slug, state, updated_at FROM provider_games WHERE provider = ? AND external_id = ?")
                .params(decision.provider(), decision.externalId()).query(Item.class).single();
    }
}
