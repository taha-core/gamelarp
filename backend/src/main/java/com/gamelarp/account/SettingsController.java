package com.gamelarp.account;

import com.gamelarp.community.People.Visibility;
import com.gamelarp.feature.Feature;
import com.gamelarp.notice.Notifier;
import java.time.DateTimeException;
import java.time.ZoneId;
import java.util.Arrays;
import java.util.Collection;
import java.util.Currency;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** How the site looks and behaves for a player, and who sees what. Everything starts private. */
@RestController
@Feature("account")
@RequestMapping("/api/me/settings")
public class SettingsController {
    /** theme, motion, timezone, region and currency are null until the player chooses. */
    public record Settings(String theme, String motion, String timezone, String region, String currency,
                           Visibility profileVisibility, Visibility activityVisibility, Visibility collectionVisibility,
                           boolean leaderboard, List<String> mutedCategories, List<String> emailCategories) {}

    /** The same names as in src/lib/theme.ts. At most six letters: that is what the column holds. */
    public static final Set<String> LOOKS = Set.of("dark", "light", "black", "white", "neon", "gold", "ember", "sunset",
            "ocean", "toxic", "sakura", "mint");
    private static final Set<String> COUNTRIES = Set.of(Locale.getISOCountries());

    private final JdbcClient db;
    private final SettingsRow row;

    public SettingsController(JdbcClient db, SettingsRow row) {
        this.db = db;
        this.row = row;
    }

    @GetMapping
    public Settings settings(@AuthenticationPrincipal AppUserDetails me) {
        row.ensure(me.getId());
        return db.sql("SELECT * FROM user_settings WHERE user_id = ?").param(me.getId())
                .query((rs, i) -> new Settings(rs.getString("theme"), rs.getString("motion"), rs.getString("timezone"),
                        rs.getString("region"), rs.getString("currency"), Visibility.valueOf(rs.getString("profile_visibility")),
                        Visibility.valueOf(rs.getString("activity_visibility")), Visibility.valueOf(rs.getString("collection_visibility")),
                        rs.getBoolean("leaderboard"), list(rs.getString("muted_categories")), list(rs.getString("email_categories")))).single();
    }

    /** Changes only what the body names; null puts a choice back to "let the device decide". */
    @PatchMapping
    @Transactional
    public Settings change(@RequestBody Map<String, Object> changes, @AuthenticationPrincipal AppUserDetails me) {
        row.ensure(me.getId());
        changes.forEach((name, value) -> {
            String text = value instanceof String s ? s : null;
            switch (name) {
                case "theme" -> set(me, "theme", value == null ? null : one(text, LOOKS));
                case "motion" -> set(me, "motion", value == null ? null : one(text, "on", "off"));
                case "timezone" -> set(me, "timezone", value == null ? null : zone(text));
                case "region" -> set(me, "region", value == null ? null : one(text, COUNTRIES));
                case "currency" -> set(me, "currency", value == null ? null : currency(text));
                case "profileVisibility" -> set(me, "profile_visibility", one(text, "PUBLIC", "FRIENDS", "PRIVATE"));
                case "activityVisibility" -> set(me, "activity_visibility", one(text, "PUBLIC", "FRIENDS", "PRIVATE"));
                case "collectionVisibility" -> set(me, "collection_visibility", one(text, "PUBLIC", "FRIENDS", "PRIVATE"));
                case "leaderboard" -> set(me, "leaderboard", Boolean.TRUE.equals(value));
                case "mutedCategories" -> set(me, "muted_categories", categories(value));
                case "emailCategories" -> set(me, "email_categories", categories(value));
                default -> throw refused();
            }
        });
        return settings(me);
    }

    /** The column names come from the list above, never from the request. */
    private void set(AppUserDetails me, String column, Object value) {
        db.sql("UPDATE user_settings SET " + column + " = :value, updated_at = CURRENT_TIMESTAMP(6) WHERE user_id = :id")
                .param("value", value).param("id", me.getId()).update();
    }

    private static List<String> list(String stored) {
        return stored.isEmpty() ? List.of() : Arrays.asList(stored.split(","));
    }

    private static String one(String value, String... allowed) {
        return one(value, Set.of(allowed));
    }

    private static String one(String value, Collection<String> allowed) {
        if (value == null || !allowed.contains(value)) {
            throw refused();
        }
        return value;
    }

    private static String zone(String value) {
        try {
            String zone = ZoneId.of(String.valueOf(value)).getId();
            if (zone.length() <= 40) {
                return zone;
            }
        } catch (DateTimeException unknown) {
            // Refused below.
        }
        throw refused();
    }

    private static String currency(String value) {
        try {
            return Currency.getInstance(String.valueOf(value)).getCurrencyCode();
        } catch (IllegalArgumentException unknown) {
            throw refused();
        }
    }

    private static String categories(Object value) {
        if (!(value instanceof List<?> names) || !Notifier.OPTIONAL.containsAll(names)) {
            throw refused();
        }
        return String.join(",", names.stream().map(String::valueOf).distinct().toList());
    }

    private static ResponseStatusException refused() {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, "Pick one of the listed options.");
    }
}
