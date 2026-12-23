package com.gamelarp.price;

import com.gamelarp.account.AppUserDetails;
import com.gamelarp.catalog.GameCatalog;
import com.gamelarp.feature.Feature;
import com.gamelarp.notice.Notifier;
import com.gamelarp.price.Offers.Kind;
import com.gamelarp.price.Offers.Offer;
import java.text.NumberFormat;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.Currency;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** What players want to hear about, and telling them once when it happens. */
@RestController
@Feature("prices")
@RequestMapping("/api/me/alerts")
public class Alerts {
    /** gameSlug null: every game on the wishlist. holds: it is the case right now, and was announced. */
    public record Alert(long id, String gameSlug, String kind, Long threshold, String region, String currency, int digits, boolean muted, boolean holds) {}

    public record New(String gameSlug, String kind, Long threshold, String region, String currency) {}

    public record Change(Long threshold, Boolean muted) {}

    private record Watch(long id, long userId, String kind, Long threshold, String currency, boolean muted, String gameSlug, Boolean holds, Long lastPrice) {}

    private static final String WISHLIST = "*";
    private static final Set<String> KINDS = Set.of("DROP", "TARGET", "PERCENT", "FREE");
    private static final Set<String> COUNTRIES = Set.of(Locale.getISOCountries());
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("d MMMM", Locale.ENGLISH);

    private final JdbcClient db;
    private final Offers offers;
    private final GameCatalog catalog;
    private final Notifier notifier;

    public Alerts(JdbcClient db, Offers offers, GameCatalog catalog, Notifier notifier) {
        this.db = db;
        this.offers = offers;
        this.catalog = catalog;
        this.notifier = notifier;
    }

    @GetMapping
    public List<Alert> list(@AuthenticationPrincipal AppUserDetails me) {
        return db.sql("SELECT a.id, NULLIF(a.game_slug, '*') AS game_slug, a.kind, a.threshold, a.region, a.currency, 0 AS digits, a.muted, "
                + "EXISTS (SELECT 1 FROM alert_state s WHERE s.alert_id = a.id AND s.holds = TRUE) AS holds "
                + "FROM price_alerts a WHERE a.user_id = ? ORDER BY a.id DESC").param(me.getId()).query(Alert.class).list().stream()
                .map(a -> a.currency().isEmpty() ? a : new Alert(a.id(), a.gameSlug(), a.kind(), a.threshold(), a.region(), a.currency(),
                        PriceSource.digits(a.currency()), a.muted(), a.holds())).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public List<Alert> add(@AuthenticationPrincipal AppUserDetails me, @RequestBody New alert) {
        String slug = alert.gameSlug() == null ? WISHLIST : catalog.canonical(alert.gameSlug());
        if (!slug.equals(WISHLIST) && !catalog.isPublished(slug)) {
            throw error(HttpStatus.NOT_FOUND, "There is no game called \"" + slug + "\".");
        }
        if (alert.kind() == null || !KINDS.contains(alert.kind()) || alert.region() == null || !COUNTRIES.contains(alert.region())) {
            throw error(HttpStatus.BAD_REQUEST, "Pick a kind of alert and a country from the lists.");
        }
        boolean target = alert.kind().equals("TARGET");
        if (target && (slug.equals(WISHLIST) || alert.currency() == null || PriceSource.digits(alert.currency()) < 0)) {
            throw error(HttpStatus.BAD_REQUEST, "A target price needs one game and a currency.");
        }
        checkThreshold(alert.kind(), alert.threshold());
        if (db.sql("SELECT COUNT(*) FROM price_alerts WHERE user_id = ?").param(me.getId()).query(Integer.class).single() >= 200) {
            throw error(HttpStatus.CONFLICT, "That's 200 alerts. Delete some first.");
        }
        String currency = target ? alert.currency() : "";
        if (db.sql("SELECT COUNT(*) FROM price_alerts WHERE user_id = ? AND game_slug = ? AND kind = ? AND region = ? AND currency = ?")
                .params(me.getId(), slug, alert.kind(), alert.region(), currency).query(Integer.class).single() > 0) {
            throw error(HttpStatus.CONFLICT, "You already have that alert.");
        }
        try {
            db.sql("INSERT INTO price_alerts (user_id, game_slug, kind, threshold, region, currency) VALUES (?, ?, ?, ?, ?, ?)")
                    .params(me.getId(), slug, alert.kind(), alert.kind().equals("DROP") || alert.kind().equals("FREE") ? null : alert.threshold(),
                            alert.region(), currency).update();
        } catch (DuplicateKeyException twice) {
            throw error(HttpStatus.CONFLICT, "You already have that alert.");
        }
        check(alert.region(), me.getId());
        return list(me);
    }

    @PatchMapping("/{id}")
    @Transactional
    public List<Alert> change(@AuthenticationPrincipal AppUserDetails me, @PathVariable long id, @RequestBody Change change) {
        Alert old = list(me).stream().filter(one -> one.id() == id).findFirst().orElseThrow(Alerts::gone);
        if (change.threshold() != null) {
            if (old.threshold() == null) {
                throw error(HttpStatus.BAD_REQUEST, "That kind of alert has no number.");
            }
            checkThreshold(old.kind(), change.threshold());
            db.sql("UPDATE price_alerts SET threshold = ? WHERE id = ? AND user_id = ?").params(change.threshold(), id, me.getId()).update();
            // A new number is a new question.
            db.sql("DELETE FROM alert_state WHERE alert_id = ?").param(id).update();
        }
        if (change.muted() != null) {
            db.sql("UPDATE price_alerts SET muted = ? WHERE id = ? AND user_id = ?").params(change.muted(), id, me.getId()).update();
        }
        check(old.region(), me.getId());
        return list(me);
    }

    @DeleteMapping("/{id}")
    public List<Alert> delete(@AuthenticationPrincipal AppUserDetails me, @PathVariable long id) {
        if (db.sql("DELETE FROM price_alerts WHERE id = ? AND user_id = ?").params(id, me.getId()).update() == 0) {
            throw gone();
        }
        return list(me);
    }

    private static void checkThreshold(String kind, Long threshold) {
        boolean fine = switch (kind) {
            case "TARGET" -> threshold != null && threshold > 0 && threshold <= 100_000_000L;
            case "PERCENT" -> threshold != null && threshold >= 1 && threshold <= 99;
            default -> true;
        };
        if (!fine) {
            throw error(HttpStatus.BAD_REQUEST, kind.equals("PERCENT") ? "Pick a discount from 1 to 99 percent." : "Enter a price above zero.");
        }
    }

    // --- Watching --------------------------------------------------------------------------------

    /**
     * Compares the region's alerts (or one player's) with the prices as they are now. An alert
     * speaks when its condition becomes true, and again only after it was false in between. A game
     * without a known price changes nothing.
     */
    void check(String region, Long onlyUser) {
        List<Watch> watches = db.sql("""
                        SELECT w.id, w.user_id, w.kind, w.threshold, w.currency, w.muted, w.game_slug, s.holds, s.price AS last_price FROM (
                          SELECT a.id, a.user_id, a.kind, a.threshold, a.currency, a.muted, a.game_slug, a.region FROM price_alerts a WHERE a.game_slug <> '*'
                          UNION ALL
                          SELECT a.id, a.user_id, a.kind, a.threshold, a.currency, a.muted, m.game_slug, a.region FROM price_alerts a
                            JOIN game_marks m ON m.user_id = a.user_id AND m.wishlist = TRUE WHERE a.game_slug = '*'
                        ) w LEFT JOIN alert_state s ON s.alert_id = w.id AND s.game_slug = w.game_slug
                        WHERE w.region = :region AND (:user = 0 OR w.user_id = :user) ORDER BY w.id""")
                .param("region", region).param("user", onlyUser == null ? 0L : onlyUser).query(Watch.class).list();
        if (watches.isEmpty()) {
            return;
        }
        List<Offer> all = offers.in(region);
        String usual = Offers.currency(all, null);
        Map<String, List<Offer>> byGame = all.stream().collect(Collectors.groupingBy(Offer::gameSlug));
        for (Watch watch : watches) {
            String currency = watch.currency().isEmpty() ? usual : watch.currency();
            List<Offer> now = byGame.getOrDefault(watch.gameSlug(), List.of()).stream().filter(offer -> offer.currency().equals(currency)).toList();
            if (!now.isEmpty()) {
                check(watch, now);
            }
        }
    }

    private void check(Watch watch, List<Offer> now) {
        Predicate<Offer> yours = offer -> offer.kind() == Kind.PAID || offer.kind() == Kind.GIVEAWAY;
        Offer best = switch (watch.kind()) {
            case "PERCENT" -> now.stream().filter(offer -> offer.kind() == Kind.PAID && offer.cut() >= watch.threshold()).min(Offers.CHEAPEST).orElse(null);
            case "FREE" -> now.stream().filter(offer -> offer.kind() == Kind.GIVEAWAY || offer.kind() == Kind.FREE_NOW).min(Offers.CHEAPEST).orElse(null);
            case "TARGET" -> now.stream().filter(yours).filter(offer -> offer.price() <= watch.threshold()).min(Offers.CHEAPEST).orElse(null);
            default -> now.stream().filter(yours).min(Offers.CHEAPEST).orElse(null);
        };
        boolean drop = watch.kind().equals("DROP");
        Long price = best == null ? null : best.price();
        // The first look at a price is where a drop is measured from.
        boolean speaks = drop ? best != null && watch.lastPrice() != null && price < watch.lastPrice() : best != null && !Boolean.TRUE.equals(watch.holds());
        boolean holds = drop ? speaks || best != null && Boolean.TRUE.equals(watch.holds()) && price.equals(watch.lastPrice()) : best != null;
        if (drop && best == null) {
            return;
        }
        if (watch.holds() == null) {
            db.sql("INSERT INTO alert_state (alert_id, game_slug, holds, price) VALUES (?, ?, ?, ?)").params(watch.id(), watch.gameSlug(), holds, price).update();
        } else if (watch.holds() != holds || !java.util.Objects.equals(price, watch.lastPrice())) {
            db.sql("UPDATE alert_state SET holds = ?, price = ? WHERE alert_id = ? AND game_slug = ?").params(holds, price, watch.id(), watch.gameSlug()).update();
        }
        if (speaks && !watch.muted()) {
            // The same news from two alerts, or twice on a day, is one message.
            String key = "deal:" + watch.gameSlug() + ":" + best.region() + ":" + best.currency() + ":" + best.kind() + ":" + price + ":" + LocalDate.now(ZoneOffset.UTC);
            notifier.send(watch.userId(), Notifier.DEALS, key, news(best, drop ? watch.lastPrice() : null), "/games/" + watch.gameSlug() + "#prices");
        }
    }

    private String news(Offer offer, Long before) {
        String until = offer.dealEndsAt() == null ? "" : " until " + DAY.format(offer.dealEndsAt().atOffset(ZoneOffset.UTC));
        String title = catalog.title(offer.gameSlug());
        return switch (offer.kind()) {
            case GIVEAWAY -> title + " is free to keep at " + offer.store() + until + ".";
            case FREE_NOW -> title + " costs nothing at " + offer.store() + " right now" + until + ". The store says whether you keep it.";
            default -> title + (before == null ? " is " : " dropped to ") + money(offer.price(), offer.currency()) + " at " + offer.store()
                    + (before == null ? "" : " from " + money(before, offer.currency()))
                    + (offer.cut() > 0 ? ", " + offer.cut() + "% off" : "") + until + ".";
        };
    }

    static String money(long amount, String currency) {
        NumberFormat format = NumberFormat.getCurrencyInstance(Locale.US);
        Currency unit = Currency.getInstance(currency);
        format.setCurrency(unit);
        int digits = Math.max(0, unit.getDefaultFractionDigits());
        format.setMinimumFractionDigits(digits);
        format.setMaximumFractionDigits(digits);
        return format.format(java.math.BigDecimal.valueOf(amount, digits));
    }

    private static ResponseStatusException gone() {
        return error(HttpStatus.NOT_FOUND, "That alert is gone.");
    }

    private static ResponseStatusException error(HttpStatus status, String message) {
        return new ResponseStatusException(status, message);
    }
}
