package com.gamelarp.achievement;

import com.gamelarp.account.AppUserDetails;
import com.gamelarp.catalog.GameCatalog;
import com.gamelarp.feature.Feature;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * Achievements inside a game. source says who vouches for one: PLAYER typed it in, STEAM reported
 * it. What Steam reported can't be changed here, and neither earns points.
 */
@RestController
@Feature("achievements")
@RequestMapping("/api/me/achievements/{slug}")
public class GameAchievements {
    /** unlockedAt is null while it is still to do. */
    public record GameAchievement(long id, String source, String name, Instant unlockedAt) {}

    public record New(@NotBlank(message = NAME) @Size(max = 120, message = NAME) String name, boolean unlocked) {
        static final String NAME = "Give it a name of 1 to 120 characters.";
    }

    public record Unlocked(boolean unlocked) {}

    private final JdbcClient db;
    private final GameCatalog catalog;

    public GameAchievements(JdbcClient db, GameCatalog catalog) {
        this.db = db;
        this.catalog = catalog;
    }

    @GetMapping
    public List<GameAchievement> list(@AuthenticationPrincipal AppUserDetails me, @PathVariable String slug) {
        return db.sql("SELECT id, source, name, unlocked_at FROM game_achievements WHERE user_id = ? AND game_slug = ? ORDER BY source, id")
                .params(me.getId(), slug).query(GameAchievement.class).list();
    }

    @PostMapping
    public List<GameAchievement> add(@AuthenticationPrincipal AppUserDetails me, @PathVariable String slug, @Valid @RequestBody New request) {
        if (!catalog.contains(slug)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "There is no game called \"" + slug + "\".");
        }
        String name = request.name().strip().replaceAll("\\s+", " ");
        String key = name.toLowerCase(Locale.ROOT);
        Integer known = db.sql("SELECT COUNT(*) FROM game_achievements WHERE user_id = ? AND game_slug = ? AND source = 'PLAYER' AND external_id = ?")
                .params(me.getId(), slug, key).query(Integer.class).single();
        if (known > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "You already have that one on the list.");
        }
        if (list(me, slug).size() >= 500) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "That's 500 for one game. Delete some first.");
        }
        db.sql("INSERT INTO game_achievements (user_id, game_slug, source, external_id, name, unlocked_at) VALUES (?, ?, 'PLAYER', ?, ?, "
                + (request.unlocked() ? "CURRENT_TIMESTAMP(6)" : "NULL") + ")").params(me.getId(), slug, key, name).update();
        return list(me, slug);
    }

    @PutMapping("/{id}")
    public List<GameAchievement> set(@AuthenticationPrincipal AppUserDetails me, @PathVariable String slug, @PathVariable long id,
                                     @RequestBody Unlocked request) {
        requireOwn(db.sql("UPDATE game_achievements SET unlocked_at = " + (request.unlocked() ? "COALESCE(unlocked_at, CURRENT_TIMESTAMP(6))" : "NULL")
                + " WHERE id = ? AND user_id = ? AND game_slug = ? AND source = 'PLAYER'").params(id, me.getId(), slug).update());
        return list(me, slug);
    }

    @DeleteMapping("/{id}")
    public List<GameAchievement> delete(@AuthenticationPrincipal AppUserDetails me, @PathVariable String slug, @PathVariable long id) {
        requireOwn(db.sql("DELETE FROM game_achievements WHERE id = ? AND user_id = ? AND game_slug = ? AND source = 'PLAYER'")
                .params(id, me.getId(), slug).update());
        return list(me, slug);
    }

    private static void requireOwn(int rows) {
        if (rows == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "That one is gone, or it came from Steam.");
        }
    }
}
