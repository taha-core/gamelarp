package com.gamelarp.community;

import com.gamelarp.account.AppUserDetails;
import com.gamelarp.catalog.GameCatalog;
import com.gamelarp.feature.Feature;
import com.gamelarp.web.RateLimit;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.DateTimeException;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * Looking for people to play with. Only logged-in players see it, and the way to answer is a
 * friend request with a note, so nobody has to post an address or a handle.
 */
@RestController
@Feature("community")
@RequestMapping("/api/me/finder")
public class FinderController {
    public record Listing(long id, String gameSlug, String platform, boolean crossplay, String language, String timezone,
                          String availability, String playStyle, String note, Player player, boolean mine, boolean open,
                          Instant expiresAt, Instant createdAt) {}

    public record Page(List<Listing> items, boolean more) {}

    public record Form(
            @NotNull(message = "Pick a game from the list first.") String gameSlug,
            @NotNull(message = PLATFORM) @Pattern(regexp = "pc|playstation|xbox|switch|mac|linux|mobile", message = PLATFORM) String platform,
            boolean crossplay,
            @NotBlank(message = LANGUAGE) @Size(max = 30, message = LANGUAGE) String language,
            @NotNull(message = ZONE) @Size(max = 40, message = ZONE) String timezone,
            @NotBlank(message = WHEN) @Size(max = 100, message = WHEN) String availability,
            @NotNull(message = STYLE) @Pattern(regexp = "CASUAL|STORY|COMPETITIVE|HUNTING", message = STYLE) String playStyle,
            @Size(max = 500, message = "Keep the note under 500 characters.") String note,
            @Min(value = 1, message = DAYS) @Max(value = 30, message = DAYS) int days) {
        static final String PLATFORM = "Pick a platform.";
        static final String LANGUAGE = "Say which language, in 30 characters or less.";
        static final String ZONE = "Pick a time zone.";
        static final String WHEN = "Say when you play, in 100 characters or less.";
        static final String STYLE = "Pick how you like to play.";
        static final String DAYS = "Keep it up for 1 to 30 days.";
    }

    private record Row(long id, String gameSlug, String platform, boolean crossplay, String language, String timezone,
                       String availability, String playStyle, String note, Long userId, Boolean opened, Instant expiresAt,
                       Instant createdAt, String username, String displayName, String avatar, Boolean openProfile) {}

    private static final int PAGE = 20;
    private static final String OPEN = "(l.state = 'OPEN' AND l.expires_at > CURRENT_TIMESTAMP(6))";

    private final JdbcClient db;
    private final GameCatalog catalog;
    private final RateLimit limits;

    public FinderController(JdbcClient db, GameCatalog catalog, RateLimit limits) {
        this.db = db;
        this.catalog = catalog;
        this.limits = limits;
    }

    /** mine=true lists the player's own, closed ones included. A platform also finds crossplay listings. */
    @GetMapping
    public Page list(@AuthenticationPrincipal AppUserDetails me, @RequestParam(defaultValue = "") String game,
                     @RequestParam(defaultValue = "") String platform, @RequestParam(defaultValue = "") String language,
                     @RequestParam(defaultValue = "") String style, @RequestParam(defaultValue = "false") boolean mine,
                     @RequestParam(required = false) Long before) {
        List<Listing> found = select(me.getId(), "l.id < :before AND " + (mine ? "l.user_id = :me AND l.state <> 'HIDDEN'"
                        : OPEN + " AND u.suspended_at IS NULL AND " + People.NOT_BLOCKED.formatted("l.user_id")
                        + " AND NOT EXISTS (SELECT 1 FROM player_blocks q WHERE q.user_id = :me AND q.other_id = l.user_id)")
                        + " AND (:game = '' OR l.game_slug = :game) AND (:platform = '' OR l.platform = :platform OR l.crossplay = TRUE)"
                        + " AND (:language = '' OR POSITION(LOWER(:language) IN LOWER(l.language)) > 0) AND (:style = '' OR l.play_style = :style)",
                game, platform, language.strip(), style, before == null ? Long.MAX_VALUE : before);
        return new Page(found.stream().limit(PAGE).toList(), found.size() > PAGE);
    }

    private List<Listing> select(long me, String where, String game, String platform, String language, String style, long before) {
        return db.sql("SELECT l.id, l.game_slug, l.platform, l.crossplay, l.language, l.timezone, l.availability, l.play_style, l.note, "
                        + "l.user_id, " + OPEN + " AS opened, l.expires_at, l.created_at, " + Player.COLUMNS
                        + " FROM listings l JOIN users u ON u.id = l.user_id" + Player.JOIN + "WHERE " + where
                        + " ORDER BY l.id DESC LIMIT " + (PAGE + 1))
                .param("me", me).param("game", game).param("platform", platform).param("language", language).param("style", style)
                .param("before", before).query(Row.class).list().stream()
                .map(l -> new Listing(l.id(), l.gameSlug(), l.platform(), l.crossplay(), l.language(), l.timezone(), l.availability(),
                        l.playStyle(), l.note(), Player.of(l.username(), l.displayName(), l.avatar(), l.openProfile()),
                        l.userId() == me, l.opened(), l.expiresAt(), l.createdAt()))
                .toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Listing create(@AuthenticationPrincipal AppUserDetails me, @Valid @RequestBody Form form) {
        check(form);
        limits.check("listing:" + me.getId(), 10, Duration.ofHours(1));
        requireRoom(me.getId(), 0);
        var key = new GeneratedKeyHolder();
        db.sql("INSERT INTO listings (user_id, game_slug, platform, crossplay, language, timezone, availability, play_style, note, expires_at) "
                        + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
                .params(me.getId(), form.gameSlug(), form.platform(), form.crossplay(), form.language().strip(), form.timezone(),
                        form.availability().strip(), form.playStyle(), note(form), until(form)).update(key, "id");
        return one(me, key.getKey().longValue());
    }

    /** Also opens a closed or expired one again. */
    @PutMapping("/{id}")
    public Listing update(@AuthenticationPrincipal AppUserDetails me, @PathVariable long id, @Valid @RequestBody Form form) {
        check(form);
        requireRoom(me.getId(), id);
        requireOwn(db.sql("UPDATE listings SET game_slug = ?, platform = ?, crossplay = ?, language = ?, timezone = ?, availability = ?, "
                        + "play_style = ?, note = ?, expires_at = ?, state = 'OPEN' WHERE id = ? AND user_id = ? AND state <> 'HIDDEN'")
                .params(form.gameSlug(), form.platform(), form.crossplay(), form.language().strip(), form.timezone(),
                        form.availability().strip(), form.playStyle(), note(form), until(form), id, me.getId()).update());
        return one(me, id);
    }

    @PostMapping("/{id}/close")
    public Listing close(@AuthenticationPrincipal AppUserDetails me, @PathVariable long id) {
        requireOwn(db.sql("UPDATE listings SET state = 'CLOSED' WHERE id = ? AND user_id = ? AND state <> 'HIDDEN'")
                .params(id, me.getId()).update());
        return one(me, id);
    }

    private Listing one(AppUserDetails me, long id) {
        return select(me.getId(), "l.id = :before", "", "", "", "", id).getFirst();
    }

    private void check(Form form) {
        if (!catalog.isPublished(form.gameSlug())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Pick a game from the list first.");
        }
        try {
            ZoneId.of(form.timezone());
        } catch (DateTimeException unknown) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, Form.ZONE);
        }
    }

    private void requireRoom(long me, long except) {
        if (db.sql("SELECT COUNT(*) FROM listings l WHERE l.user_id = ? AND l.id <> ? AND " + OPEN).params(me, except)
                .query(Integer.class).single() >= 5) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "You can have five open at a time. Close one first.");
        }
    }

    private static String note(Form form) {
        return form.note() == null || form.note().isBlank() ? null : form.note().strip();
    }

    private static LocalDateTime until(Form form) {
        return LocalDateTime.now(ZoneOffset.UTC).plusDays(form.days());
    }

    private static void requireOwn(int rows) {
        if (rows == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "That listing is gone, or it isn't yours.");
        }
    }
}
