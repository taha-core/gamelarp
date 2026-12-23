package com.gamelarp.price;

import com.fasterxml.jackson.databind.JsonNode;
import com.gamelarp.catalog.GameCatalog;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** What stores ask for a game now, and what they asked since GameLarp started looking. */
@Component
public class Offers {
    /** GIVEAWAY: yours for good. FREE_NOW: no price at the moment, and nobody says for how long. */
    public enum Kind { PAID, FREE_TO_PLAY, GIVEAWAY, FREE_NOW }

    /** price is null when it isn't known, for example after a deal ended. Never 0 for that. */
    public record Offer(long id, String gameSlug, String store, String platform, String edition, String region, String currency, String url,
                        Kind kind, boolean available, Long price, Long regularPrice, Instant dealEndsAt, Instant checkedAt, Instant firstSeenAt) {
        /** Whole percent off, rounded down so that it never promises more. */
        public int cut() {
            return price == null || regularPrice == null || regularPrice <= price || kind == Kind.FREE_TO_PLAY ? 0
                    : (int) ((regularPrice - price) * 100 / regularPrice);
        }

        /** Without a price that was only good until a moment ago. */
        Offer now(Instant now) {
            return dealEndsAt == null || dealEndsAt.isAfter(now) ? this
                    : new Offer(id, gameSlug, store, platform, edition, region, currency, url, Kind.PAID, available, null, regularPrice, null, checkedAt, firstSeenAt);
        }
    }

    /** One line of a source's answer. */
    record Seen(String gameSlug, String store, String currency, String url, Kind kind, long price, Long regular, Instant endsAt) {
        String key(String edition) {
            return gameSlug + "|" + store.toLowerCase() + "|" + edition + "|" + currency;
        }
    }

    private static final String SELECT = "SELECT id, game_slug, store, platform, edition, region, currency, url, kind, available, price, regular_price, "
            + "deal_ends_at, checked_at, first_seen_at FROM offers WHERE ";

    private final JdbcClient db;
    private final JdbcTemplate batch;
    private final GameCatalog catalog;
    private final Map<String, String> editions = new HashMap<>();

    public Offers(JdbcClient db, JdbcTemplate batch, GameCatalog catalog, com.gamelarp.connect.GameMatcher matcher) {
        this.db = db;
        this.batch = batch;
        this.catalog = catalog;
        editions.putAll(matcher.editions());
    }

    /** The edition behind the game's Steam number. Prices of any other edition are another matter. */
    public String edition(String slug) {
        JsonNode game = catalog.get(slug);
        JsonNode own = game == null ? null : game.at("/facts/edition");
        return own != null && own.isTextual() ? own.asText() : editions.getOrDefault(slug, "Standard");
    }

    public List<Offer> of(String slug, String region) {
        Instant now = Instant.now();
        String edition = edition(slug);
        return db.sql(SELECT + "game_slug = ? AND region = ?").params(slug, region).query(Offer.class).list().stream()
                .filter(offer -> offer.edition().equals(edition)).map(offer -> offer.now(now)).toList();
    }

    /** Everything on sale in a region now, in the tracked editions. */
    public List<Offer> in(String region) {
        Instant now = Instant.now();
        return db.sql(SELECT + "region = ? AND available = TRUE").param(region).query(Offer.class).list().stream()
                .filter(offer -> offer.edition().equals(edition(offer.gameSlug()))).map(offer -> offer.now(now)).filter(offer -> offer.price() != null)
                .toList();
    }

    /** The currency most stores in a region use; the wanted one if any store does. */
    public static String currency(Collection<Offer> offers, String wanted) {
        if (wanted != null && offers.stream().anyMatch(offer -> offer.currency().equals(wanted))) {
            return wanted;
        }
        return offers.stream().collect(Collectors.groupingBy(Offer::currency, Collectors.counting())).entrySet().stream()
                .max(Map.Entry.<String, Long>comparingByValue().thenComparing(Map.Entry.comparingByKey())).map(Map.Entry::getKey).orElse(null);
    }

    /** Lowest first; what costs nothing for good before what is only free today. */
    public static final Comparator<Offer> CHEAPEST = Comparator.comparing(Offer::price).thenComparing(Offer::kind).thenComparing(Offer::store);

    /**
     * Takes over a whole answer for a region. A store that no longer lists a game becomes
     * unavailable. History only gets a row where something changed. Call it in a transaction.
     */
    void store(String source, String region, Collection<Seen> answer) {
        // The column's precision, because the history rows are found by it below.
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC).truncatedTo(ChronoUnit.MICROS);
        // The same store twice is the same edition with a voucher or a second listing: the lower price counts.
        Map<String, Seen> seen = answer.stream().collect(Collectors.toMap(one -> one.key(edition(one.gameSlug())), Function.identity(),
                (a, b) -> a.price() <= b.price() ? a : b));
        Map<String, Offer> known = db.sql(SELECT + "source = ? AND region = ?").params(source, region).query(Offer.class).list().stream()
                .collect(Collectors.toMap(o -> o.gameSlug() + "|" + o.store().toLowerCase() + "|" + o.edition() + "|" + o.currency(), Function.identity()));
        List<Object[]> added = new ArrayList<>();
        List<Object[]> changed = new ArrayList<>();
        List<Object[]> same = new ArrayList<>();
        seen.forEach((key, one) -> {
            Offer old = known.remove(key);
            LocalDateTime ends = one.endsAt() == null ? null : LocalDateTime.ofInstant(one.endsAt(), ZoneOffset.UTC);
            if (old == null) {
                added.add(new Object[] {source, one.gameSlug(), one.store(), edition(one.gameSlug()), region, one.currency(), one.url(), one.kind().name(),
                        one.price(), one.regular(), ends, now, now, now});
            } else if (!old.available() || old.kind() != one.kind() || !Objects.equals(old.price(), one.price()) || !Objects.equals(old.regularPrice(), one.regular())) {
                changed.add(new Object[] {one.url(), one.kind().name(), true, one.price(), one.regular(), ends, now, old.id()});
            } else if (!Objects.equals(old.url(), one.url()) || !Objects.equals(old.dealEndsAt(), one.endsAt())) {
                same.add(new Object[] {one.url(), ends, old.id()});
            }
        });
        known.values().stream().filter(Offer::available).forEach(gone ->
                changed.add(new Object[] {gone.url(), gone.kind().name(), false, null, gone.regularPrice(), null, now, gone.id()}));
        batch.batchUpdate("INSERT INTO offers (source, game_slug, store, edition, region, currency, url, kind, price, regular_price, deal_ends_at, "
                + "checked_at, changed_at, first_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", added);
        batch.batchUpdate("UPDATE offers SET url = ?, kind = ?, available = ?, price = ?, regular_price = ?, deal_ends_at = ?, changed_at = ? WHERE id = ?", changed);
        batch.batchUpdate("UPDATE offers SET url = ?, deal_ends_at = ? WHERE id = ?", same);
        db.sql("INSERT INTO price_snapshots (offer_id, price, regular_price, kind, available, seen_at) "
                + "SELECT id, price, regular_price, kind, available, changed_at FROM offers WHERE region = ? AND source = ? AND changed_at = ?")
                .params(region, source, now).update();
        db.sql("UPDATE offers SET checked_at = ? WHERE region = ? AND source = ?").params(now, region, source).update();
    }
}
