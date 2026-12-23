package com.gamelarp.price;

import com.gamelarp.catalog.GameCatalog;
import com.gamelarp.feature.Feature;
import com.gamelarp.price.Offers.Kind;
import com.gamelarp.price.Offers.Offer;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** Prices for everybody; `digits` says how many of an amount's digits come after the point. Which regions there are depends on the server's settings and its players. */
@RestController
@Feature("prices")
@RequestMapping("/api/prices")
public class PriceController {
    /** OFF: no price source here. WAITING: this region is read soon, or not at all. */
    public enum State { OFF, WAITING, READY }

    /** The lowest price of one game in the list's currency. */
    public record Best(String gameSlug, long price, int cut, Kind kind) {}

    public record All(State state, String region, String currency, int digits, Instant checkedAt, boolean stale, List<String> regions, List<Best> games) {}

    public record ShownOffer(long id, String store, String platform, String edition, String currency, int digits, String url, Kind kind, boolean available,
                             Long price, Long regularPrice, int cut, Instant dealEndsAt, Instant checkedAt) {}

    public record One(State state, String region, String edition, Instant checkedAt, boolean stale, List<String> regions, List<ShownOffer> offers) {}

    public record Point(Long price, Long regularPrice, Kind kind, boolean available, Instant seenAt) {}

    /** since: the first time GameLarp saw this offer. There is nothing from before. lowest leaves free days out. */
    public record History(long offerId, String store, String edition, String region, String currency, int digits, Instant since, Instant checkedAt,
                          Point lowest, List<Point> points) {}

    // Read every six hours, so a day without news means something is wrong.
    private static final Duration FRESH = Duration.ofHours(24);

    private final JdbcClient db;
    private final Offers offers;
    private final PriceSource source;
    private final GameCatalog catalog;

    public PriceController(JdbcClient db, Offers offers, PriceSource source, GameCatalog catalog) {
        this.db = db;
        this.offers = offers;
        this.source = source;
        this.catalog = catalog;
    }

    /** For filters and sorting. All in one currency: amounts in two of them can't be compared. */
    @GetMapping
    public All all(@RequestParam(defaultValue = "US") String region, @RequestParam(required = false) String currency) {
        Instant checked = checked(region);
        List<Offer> all = checked == null ? List.of() : offers.in(region);
        String one = Offers.currency(all, currency);
        List<Best> best = all.stream().filter(offer -> offer.currency().equals(one)).collect(Collectors.groupingBy(Offer::gameSlug)).values().stream()
                .map(list -> list.stream().min(Offers.CHEAPEST).orElseThrow()).map(offer -> new Best(offer.gameSlug(), offer.price(), offer.cut(), offer.kind()))
                .sorted(Comparator.comparing(Best::gameSlug)).toList();
        return new All(state(checked), region, one, one == null ? 0 : PriceSource.digits(one), checked, stale(checked), regions(), best);
    }

    @GetMapping("/{slug}")
    public One one(@PathVariable String slug, @RequestParam(defaultValue = "US") String region) {
        String now = catalog.canonical(slug);
        if (!catalog.contains(now)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "There is no game called \"" + slug + "\".");
        }
        Instant checked = checked(region);
        List<ShownOffer> shown = offers.of(now, region).stream()
                .sorted(Comparator.comparing((Offer offer) -> !offer.available()).thenComparing(offer -> offer.price() == null)
                        .thenComparing(Offer::price, Comparator.nullsLast(Comparator.naturalOrder())).thenComparing(Offer::store))
                .map(o -> new ShownOffer(o.id(), o.store(), o.platform(), o.edition(), o.currency(), PriceSource.digits(o.currency()), o.url(), o.kind(), o.available(), o.price(),
                        o.regularPrice(), o.cut(), o.dealEndsAt(), o.checkedAt())).toList();
        return new One(state(checked), region, offers.edition(now), checked, stale(checked), regions(), shown);
    }

    /** Between two points the price stayed the same. */
    @GetMapping("/{slug}/history")
    public History history(@PathVariable String slug, @RequestParam long offer) {
        record Row(String store, String edition, String region, String currency, Instant firstSeenAt, Instant checkedAt) {}
        Row row = db.sql("SELECT store, edition, region, currency, first_seen_at, checked_at FROM offers WHERE id = ? AND game_slug = ?")
                .params(offer, catalog.canonical(slug)).query(Row.class).optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "That offer is gone."));
        // shortcut: the newest 2,000 changes, which is years of daily changes; page through them if that ever fills up.
        List<Point> points = db.sql("SELECT price, regular_price, kind, available, seen_at FROM price_snapshots WHERE offer_id = ? ORDER BY id DESC LIMIT 2000")
                .param(offer).query(Point.class).list().reversed();
        Point lowest = points.stream().filter(point -> point.price() != null && point.kind() == Kind.PAID && point.available())
                .min(Comparator.comparing(Point::price)).orElse(null);
        return new History(offer, row.store(), row.edition(), row.region(), row.currency(), PriceSource.digits(row.currency()), row.firstSeenAt(), row.checkedAt(), lowest, points);
    }

    private List<String> regions() {
        return db.sql("SELECT region FROM price_runs WHERE checked_at IS NOT NULL ORDER BY region").query(String.class).list();
    }

    private Instant checked(String region) {
        return !source.configured() ? null : db.sql("SELECT checked_at FROM price_runs WHERE region = ? AND checked_at IS NOT NULL").param(region)
                .query(Instant.class).optional().orElse(null);
    }

    private State state(Instant checked) {
        return !source.configured() ? State.OFF : checked == null ? State.WAITING : State.READY;
    }

    private static boolean stale(Instant checked) {
        return checked != null && checked.isBefore(Instant.now().minus(FRESH));
    }
}
