package com.gamelarp.picks;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gamelarp.account.AppUserDetails;
import com.gamelarp.account.SettingsRow;
import com.gamelarp.catalog.GameCatalog;
import com.gamelarp.feature.Feature;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * What a player told "What should I play next?". The suggestions themselves are worked out on the
 * site (src/lib/picks.ts), from the catalog and the player's own library.
 */
@RestController
@Feature("picks")
@RequestMapping("/api/me/picks")
public class PicksController {
    private static final String OPTION = "Pick one of the listed options.";

    /** The last answers, so the questions don't have to be answered again. */
    public record Answers(@Size(max = 8, message = OPTION) List<@NotNull @Pattern(regexp = "[a-z]{1,20}", message = OPTION) String> genres,
                          @Pattern(regexp = "[a-z]{1,20}", message = OPTION) String mood,
                          @Pattern(regexp = "[a-z]{1,20}", message = OPTION) String time,
                          @Pattern(regexp = "[a-z]{1,20}", message = OPTION) String mode,
                          @Pattern(regexp = "[a-z]{1,20}", message = OPTION) String pain,
                          @Pattern(regexp = "[a-z]{1,20}", message = OPTION) String platform,
                          @Pattern(regexp = "[a-z]{1,20}", message = OPTION) String from,
                          Boolean replays, Boolean pc) {}

    public record Picks(Answers answers, List<String> hidden, List<String> less) {}

    public record Feedback(@NotNull(message = OPTION) @Pattern(regexp = "HIDE|LESS|NONE", message = OPTION) String kind) {}

    private final JdbcClient db;
    private final GameCatalog catalog;
    private final SettingsRow settings;
    private final ObjectMapper mapper;

    public PicksController(JdbcClient db, GameCatalog catalog, SettingsRow settings, ObjectMapper mapper) {
        this.db = db;
        this.catalog = catalog;
        this.settings = settings;
        this.mapper = mapper;
    }

    @GetMapping
    public Picks get(@AuthenticationPrincipal AppUserDetails me) throws JsonProcessingException {
        String answers = db.sql("SELECT pick_prefs FROM user_settings WHERE user_id = ? AND pick_prefs IS NOT NULL")
                .param(me.getId()).query(String.class).optional().orElse(null);
        return new Picks(answers == null ? null : mapper.readValue(answers, Answers.class), games(me, "HIDE"), games(me, "LESS"));
    }

    private List<String> games(AppUserDetails me, String kind) {
        return db.sql("SELECT game_slug FROM pick_feedback WHERE user_id = ? AND kind = ? ORDER BY created_at DESC")
                .params(me.getId(), kind).query(String.class).list();
    }

    @PutMapping
    @Transactional
    public Picks save(@Valid @RequestBody Answers answers, @AuthenticationPrincipal AppUserDetails me) throws JsonProcessingException {
        settings.ensure(me.getId());
        db.sql("UPDATE user_settings SET pick_prefs = ? WHERE user_id = ?")
                .params(mapper.writeValueAsString(answers), me.getId()).update();
        return get(me);
    }

    /** HIDE: never again. LESS: fewer like it. NONE takes either back. */
    @PutMapping("/{slug}")
    @Transactional
    public Picks feedback(@PathVariable String slug, @Valid @RequestBody Feedback request,
                          @AuthenticationPrincipal AppUserDetails me) throws JsonProcessingException {
        if (!catalog.contains(slug)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "There is no game called \"" + slug + "\".");
        }
        db.sql("DELETE FROM pick_feedback WHERE user_id = ? AND game_slug = ?").params(me.getId(), slug).update();
        if (!request.kind().equals("NONE")) {
            db.sql("INSERT INTO pick_feedback (user_id, game_slug, kind) VALUES (?, ?, ?)")
                    .params(me.getId(), slug, request.kind()).update();
        }
        return get(me);
    }

    /** Forgets the answers and everything that was hidden. */
    @DeleteMapping
    @Transactional
    public Picks reset(@AuthenticationPrincipal AppUserDetails me) throws JsonProcessingException {
        db.sql("UPDATE user_settings SET pick_prefs = NULL WHERE user_id = ?").param(me.getId()).update();
        db.sql("DELETE FROM pick_feedback WHERE user_id = ?").param(me.getId()).update();
        return get(me);
    }
}
