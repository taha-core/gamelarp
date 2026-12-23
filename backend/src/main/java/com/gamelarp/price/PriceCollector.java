package com.gamelarp.price;

import com.gamelarp.catalog.GameCatalog;
import com.gamelarp.connect.GameMatcher;
import com.gamelarp.feature.Features;
import com.gamelarp.price.Offers.Kind;
import com.gamelarp.price.Offers.Seen;
import com.gamelarp.price.PriceSource.Deal;
import com.gamelarp.price.PriceSource.Gift;
import com.gamelarp.web.Remote.Trouble;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Reads each region's prices every six hours: a handful of calls for the whole catalog. If the
 * source fails, the old prices stay with the time they were checked, and the pause grows.
 */
@Component
public class PriceCollector {
    private static final Logger log = LoggerFactory.getLogger(PriceCollector.class);
    private static final Duration MOST = Duration.ofHours(6);

    private record Due(String region, LocalDateTime runAfter, int attempts) {}

    private final JdbcClient db;
    private final PriceSource source;
    private final Offers offers;
    private final Alerts alerts;
    private final GameMatcher matcher;
    private final GameCatalog catalog;
    private final Features features;
    private final TransactionTemplate tx;
    private final List<String> always;
    private final Duration every;
    private Map<String, String> ids = Map.of();
    private Instant idsUntil = Instant.MIN;

    PriceCollector(JdbcClient db, PriceSource source, Offers offers, Alerts alerts, GameMatcher matcher, GameCatalog catalog, Features features,
                   TransactionTemplate tx, @Value("${gamelarp.prices.regions}") List<String> always,
                   @Value("${gamelarp.prices.every}") Duration every) {
        this.db = db;
        this.source = source;
        this.offers = offers;
        this.alerts = alerts;
        this.matcher = matcher;
        this.catalog = catalog;
        this.features = features;
        this.tx = tx;
        this.always = always;
        this.every = every;
    }

    @Scheduled(initialDelay = 20_000, fixedDelay = 10_000)
    public void tick() {
        if (!features.on("prices") || !source.configured()) {
            return;
        }
        Set<String> wanted = wanted();
        for (String region : wanted) {
            if (db.sql("SELECT COUNT(*) FROM price_runs WHERE region = ?").param(region).query(Integer.class).single() == 0) {
                try {
                    db.sql("INSERT INTO price_runs (region, run_after) VALUES (?, ?)").params(region, now()).update();
                } catch (DuplicateKeyException another) {
                    // Another server was faster.
                }
            }
        }
        Due due = db.sql("SELECT region, run_after, attempts FROM price_runs WHERE run_after <= ? ORDER BY run_after").param(now()).query(Due.class).list()
                .stream().filter(run -> wanted.contains(run.region())).findFirst().orElse(null);
        if (due == null || db.sql("UPDATE price_runs SET run_after = ?, attempts = attempts + 1 WHERE region = ? AND run_after = ?")
                .params(now().plusMinutes(15), due.region(), due.runAfter()).update() == 0) {
            return;
        }
        try {
            collect(due.region());
        } catch (Trouble e) {
            // 5 minutes, 10, 20 and so on, or as long as they ask, at most six hours.
            Duration wait = Duration.ofMinutes(5L << Math.min(6, due.attempts()));
            wait = e.waitFor() != null && e.waitFor().compareTo(wait) > 0 ? e.waitFor() : wait;
            wait = wait.compareTo(MOST) > 0 ? MOST : wait;
            log.warn("No prices for {} this time: {}", due.region(), e.getMessage());
            db.sql("UPDATE price_runs SET run_after = ?, error = ? WHERE region = ?").params(now().plus(wait), e.getMessage(), due.region()).update();
        }
    }

    private Set<String> wanted() {
        Set<String> wanted = new LinkedHashSet<>(always);
        wanted.addAll(db.sql("SELECT DISTINCT region FROM price_alerts").query(String.class).list());
        wanted.addAll(db.sql("SELECT DISTINCT s.region FROM user_settings s WHERE s.region IS NOT NULL AND EXISTS "
                + "(SELECT 1 FROM daily_active d WHERE d.user_id = s.user_id AND d.active_on >= ?)").param(now().minusDays(30).toLocalDate()).query(String.class).list());
        return wanted;
    }

    private void collect(String region) {
        Map<String, List<String>> slugs = new HashMap<>();
        matcher.steamNumbers().forEach((slug, app) -> {
            if (catalog.isPublished(slug)) {
                slugs.computeIfAbsent(app, one -> new ArrayList<>()).add(slug);
            }
        });
        if (idsUntil.isBefore(Instant.now()) || !ids.keySet().equals(slugs.keySet())) {
            Map<String, String> found = source.ids(slugs.keySet());
            ids = new HashMap<>();
            // Those they don't know are kept as well, as null, so they aren't asked for every time.
            slugs.keySet().forEach(app -> ids.put(app, found.get(app)));
            idsUntil = Instant.now().plus(Duration.ofDays(1));
        }
        Map<String, List<String>> byId = new HashMap<>();
        ids.forEach((app, id) -> {
            if (id != null) {
                byId.computeIfAbsent(id, one -> new ArrayList<>()).addAll(slugs.get(app));
            }
        });
        List<Deal> deals = source.deals(region, byId.keySet());
        List<Gift> gifts = source.gifts().stream().filter(gift -> byId.containsKey(gift.id()) && (gift.endsAt() == null || gift.endsAt().isAfter(Instant.now()))).toList();
        List<Seen> seen = new ArrayList<>();
        for (Deal deal : deals) {
            Gift gift = gifts.stream().filter(one -> one.id().equals(deal.id()) && deal.store().equalsIgnoreCase(one.store())).findFirst().orElse(null);
            Kind kind = deal.price() > 0 ? Kind.PAID : gift != null ? Kind.GIVEAWAY : deal.regular() == 0 ? Kind.FREE_TO_PLAY : Kind.FREE_NOW;
            Instant ends = gift != null && kind == Kind.GIVEAWAY && gift.endsAt() != null ? gift.endsAt() : deal.endsAt();
            for (String slug : byId.getOrDefault(deal.id(), List.of())) {
                seen.add(new Seen(slug, deal.store(), deal.currency(), deal.url(), kind, deal.price(), deal.regular(), ends));
            }
        }
        tx.executeWithoutResult(status -> {
            offers.store(PriceSource.NAME, region, seen);
            alerts.check(region, null);
            db.sql("UPDATE price_runs SET checked_at = ?, run_after = ?, attempts = 0, error = NULL WHERE region = ?")
                    .params(now(), now().plus(every), region).update();
        });
    }

    private static LocalDateTime now() {
        return LocalDateTime.now(ZoneOffset.UTC);
    }
}
