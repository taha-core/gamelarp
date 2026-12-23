package com.gamelarp;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.gamelarp.price.PriceCollector;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.ScheduledAnnotationBeanPostProcessor;
import org.springframework.security.core.userdetails.UserDetails;

/** Prices, their history and alerts against FakeProviders. No price in here is a real one. */
class PriceTest extends ProviderTestBase {
    private static final String HADES = "id-hades";
    private static final String CELESTE = "id-celeste";

    @Autowired PriceCollector collector;
    @Autowired ScheduledAnnotationBeanPostProcessor timers;

    @BeforeEach
    void calm() {
        // Prices are only read when a test says so.
        timers.postProcessBeforeDestruction(collector, "priceCollector");
        FAKE.mood = "OK";
        FAKE.prices.clear();
        FAKE.giveaways = "[]";
        FAKE.calls.clear();
        db.sql("DELETE FROM price_runs").update();
    }

    private static String deal(String store, double price, double regular, String currency, Instant ends) {
        return String.format(Locale.ROOT, """
                {"shop": {"id": 1, "name": "%s"}, "price": {"amount": %.2f, "currency": "%s"}, "regular": {"amount": %.2f, "currency": "%s"},
                 "cut": 1, "expiry": %s, "url": "https://itad.link/%s"}""", store, price, currency, regular, currency,
                ends == null ? "null" : "\"" + ends + "\"", store.toLowerCase(Locale.ROOT));
    }

    private static String game(String id, String... deals) {
        return "{\"id\": \"" + id + "\", \"deals\": [" + String.join(",", deals) + "]}";
    }

    private static void answer(String region, String... games) {
        FAKE.prices.put(region, "[" + String.join(",", games) + "]");
    }

    /** Reads a region now, however many others are waiting. */
    private void collect(String region) {
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        db.sql("UPDATE price_runs SET run_after = ? WHERE region = ?").params(now.minusYears(1), region).update();
        do {
            collector.tick();
            // The minute: a region that was only just added is due "now", and the database may round that up.
        } while (db.sql("SELECT COUNT(*) FROM price_runs WHERE region = ? AND run_after > ?").params(region, now.plusMinutes(1)).query(Integer.class).single() == 0);
    }

    private JsonNode prices(String slug, String region) throws Exception {
        return get(null, "/api/prices/" + slug + "?region=" + region).is(200).json();
    }

    private List<String> deals(UserDetails as) {
        return db.sql("SELECT text FROM notifications WHERE user_id = ? AND category = 'DEALS' ORDER BY id").param(id(as)).query(String.class).list();
    }

    private long alert(UserDetails as, String json) throws Exception {
        return post(as, "/api/me/alerts", json).is(201).at("/0/id").asLong();
    }

    @Test
    void aTargetSpeaksOnceUntilItWasFalseInBetween() throws Exception {
        answer("US", game(HADES, deal("Steam", 24.99, 24.99, "USD", null)));
        collect("US");
        alert(ada, "{\"gameSlug\": \"hades\", \"kind\": \"TARGET\", \"threshold\": 1500, \"region\": \"US\", \"currency\": \"USD\"}");
        assertThat(deals(ada)).isEmpty();

        answer("US", game(HADES, deal("Steam", 12.49, 24.99, "USD", Instant.now().plus(Duration.ofDays(3)))));
        collect("US");
        assertThat(deals(ada)).singleElement().asString().startsWith("Hades is $12.49 at Steam, 50% off until ");
        // The same answer again, and an even lower price under the same target: still one message.
        collect("US");
        answer("US", game(HADES, deal("Steam", 9.99, 24.99, "USD", null)));
        collect("US");
        assertThat(deals(ada)).hasSize(1);

        answer("US", game(HADES, deal("Steam", 24.99, 24.99, "USD", null)));
        collect("US");
        answer("US", game(HADES, deal("Steam", 11.24, 24.99, "USD", null)));
        collect("US");
        assertThat(deals(ada)).hasSize(2);
        assertThat(deals(ben)).isEmpty();
    }

    @Test
    void historyHasARowForEachChangeAndStartsWithTheFirstLook() throws Exception {
        for (double price : new double[] {24.99, 24.99, 12.49, 12.49, 24.99}) {
            answer("US", game(HADES, deal("Steam", price, 24.99, "USD", null)));
            collect("US");
        }
        long offer = prices("hades", "US").at("/offers/0/id").asLong();
        JsonNode history = get(null, "/api/prices/hades/history?offer=" + offer).is(200).json();
        assertThat(history.path("points").findValuesAsText("price")).containsExactly("2499", "1249", "2499");
        assertThat(history.at("/lowest/price").asLong()).isEqualTo(1249);
        assertThat(history.path("since").asText()).isEqualTo(history.at("/points/0/seenAt").asText());
        // Another game's offer isn't reachable through this one.
        get(null, "/api/prices/celeste/history?offer=" + offer).is(404);
    }

    @Test
    void anEndedDealLeavesNoPriceInsteadOfAnOldOneOrZero() throws Exception {
        answer("US", game(HADES, deal("Steam", 12.49, 24.99, "USD", Instant.now().plus(Duration.ofHours(1)))));
        collect("US");
        db.sql("UPDATE offers SET deal_ends_at = ?").param(LocalDateTime.now(ZoneOffset.UTC).minusMinutes(1)).update();
        JsonNode offer = prices("hades", "US").at("/offers/0");
        assertThat(offer.path("price").isNull()).isTrue();
        assertThat(offer.path("regularPrice").asLong()).isEqualTo(2499);
        assertThat(offer.path("url").asText()).isEqualTo("https://itad.link/steam");
        assertThat(get(null, "/api/prices?region=US").at("/games")).isEmpty();
        // Nor does an alert take it for a deal.
        alert(ada, "{\"gameSlug\": \"hades\", \"kind\": \"PERCENT\", \"threshold\": 40, \"region\": \"US\"}");
        assertThat(deals(ada)).isEmpty();
    }

    @Test
    void anotherEditionNeverCounts() throws Exception {
        answer("US", game(HADES, deal("Steam", 24.99, 24.99, "USD", null)), game("id-hades-deluxe", deal("GOG", 1.00, 39.99, "USD", null)));
        collect("US");
        alert(ada, "{\"gameSlug\": \"hades\", \"kind\": \"PERCENT\", \"threshold\": 10, \"region\": \"US\"}");
        assertThat(prices("hades", "US").path("offers").findValuesAsText("store")).containsExactly("Steam");
        // One that was stored under another edition's name stays out as well.
        db.sql("UPDATE offers SET edition = 'Deluxe', price = 100").update();
        assertThat(prices("hades", "US").path("offers")).isEmpty();
        assertThat(get(null, "/api/prices?region=US").at("/games")).isEmpty();
        assertThat(deals(ada)).isEmpty();
    }

    @Test
    void regionsAndCurrenciesStayApart() throws Exception {
        answer("US", game(HADES, deal("Steam", 24.99, 24.99, "USD", null)));
        answer("PK", game(HADES, deal("Steam", 9.99, 9.99, "USD", null), deal("GOG", 5.00, 9.99, "USD", null), deal("Shop", 1500, 3000, "PKR", null)));
        collect("US");
        assertThat(get(null, "/api/prices/hades?region=PK").at("/state").asText()).isEqualTo("WAITING");
        // An alert for Pakistan is what makes the server read Pakistan.
        alert(ada, "{\"gameSlug\": \"hades\", \"kind\": \"TARGET\", \"threshold\": 200000, \"region\": \"PK\", \"currency\": \"PKR\"}");
        alert(ben, "{\"gameSlug\": \"hades\", \"kind\": \"TARGET\", \"threshold\": 1000, \"region\": \"US\", \"currency\": \"USD\"}");
        collect("PK");
        assertThat(deals(ada)).singleElement().asString().startsWith("Hades is PKR").contains("1,500.00 at Shop, 50% off");
        assertThat(deals(ben)).isEmpty();
        // Lists use one currency: the wanted one if a store has it, otherwise the usual one.
        JsonNode usual = get(null, "/api/prices?region=PK").json();
        assertThat(usual.path("currency").asText()).isEqualTo("USD");
        assertThat(usual.at("/games/0/price").asLong()).isEqualTo(500);
        assertThat(get(null, "/api/prices?region=PK&currency=PKR").at("/games/0/price").asLong()).isEqualTo(150000);
        assertThat(get(null, "/api/prices?region=PK&currency=EUR").at("/currency").asText()).isEqualTo("USD");
        assertThat(get(null, "/api/prices?region=US").at("/games/0/price").asLong()).isEqualTo(2499);
    }

    @Test
    void anOutageKeepsThePricesAndTheirAge() throws Exception {
        answer("US", game(HADES, deal("Steam", 24.99, 24.99, "USD", null)));
        collect("US");
        alert(ada, "{\"gameSlug\": \"hades\", \"kind\": \"FREE\", \"region\": \"US\"}");
        for (String mood : new String[] {"DOWN", "SLOW", "BUSY", "DENIED"}) {
            db.sql("UPDATE price_runs SET error = NULL").update();
            FAKE.mood = mood;
            collect("US");
            assertThat(prices("hades", "US").at("/offers/0/price").asLong()).as(mood).isEqualTo(2499);
        }
        // They asked for ten minutes, so it's at least that long.
        FAKE.mood = "BUSY";
        db.sql("UPDATE price_runs SET error = NULL, attempts = 0").update();
        collect("US");
        assertThat(db.sql("SELECT run_after FROM price_runs WHERE region = 'US'").query(LocalDateTime.class).single())
                .isAfter(LocalDateTime.now(ZoneOffset.UTC).plusMinutes(9));
        assertThat(prices("hades", "US").path("stale").asBoolean()).isFalse();
        db.sql("UPDATE price_runs SET checked_at = ?").param(LocalDateTime.now(ZoneOffset.UTC).minusHours(25)).update();
        assertThat(prices("hades", "US").path("stale").asBoolean()).isTrue();
        assertThat(deals(ada)).isEmpty();
        assertThat(db.sql("SELECT COUNT(*) FROM price_snapshots").query(Integer.class).single()).isEqualTo(1);
    }

    @Test
    void freeMeansFourDifferentThings() throws Exception {
        String soon = Instant.now().plus(Duration.ofDays(2)).toString();
        answer("US", game(HADES, deal("Epic Game Store", 0, 24.99, "USD", null), deal("Steam", 0, 24.99, "USD", null)), game(CELESTE, deal("Steam", 0, 0, "USD", null)));
        FAKE.giveaways = "[{\"id\": 1, \"title\": \"x\", \"shop\": {\"id\": 16, \"name\": \"Epic Game Store\"}, \"url\": \"https://itad.link/gift\", \"expiry\": \"" + soon
                + "\", \"games\": [{\"id\": \"" + HADES + "\"}]}]";
        collect("US");
        JsonNode offers = prices("hades", "US").path("offers");
        assertThat(offers.findValuesAsText("kind")).containsExactly("GIVEAWAY", "FREE_NOW");
        assertThat(offers.at("/0/dealEndsAt").asText()).startsWith(soon.substring(0, 16));
        assertThat(prices("celeste", "US").at("/offers/0/kind").asText()).isEqualTo("FREE_TO_PLAY");
        assertThat(prices("celeste", "US").at("/offers/0/cut").asInt()).isZero();

        // A game that is always free is no news, and neither is an unknown price.
        for (String slug : new String[] {"hades", "celeste", "elden-ring"}) {
            alert(ada, "{\"gameSlug\": \"" + slug + "\", \"kind\": \"FREE\", \"region\": \"US\"}");
        }
        assertThat(deals(ada)).singleElement().asString().startsWith("Hades is free to keep at Epic Game Store until ");
        // Neither free day is the lowest price ever paid.
        assertThat(get(null, "/api/prices/hades/history?offer=" + offers.at("/0/id").asLong()).at("/lowest").isNull()).isTrue();
    }

    @Test
    void aStoreThatStopsSellingIsUnavailableNotFree() throws Exception {
        answer("US", game(HADES, deal("Steam", 24.99, 24.99, "USD", null), deal("GOG", 20.00, 24.99, "USD", null)));
        collect("US");
        answer("US", game(HADES, deal("Steam", 24.99, 24.99, "USD", null)));
        collect("US");
        JsonNode offers = prices("hades", "US").path("offers");
        assertThat(offers.at("/0/store").asText()).isEqualTo("Steam");
        assertThat(offers.at("/1/available").asBoolean()).isFalse();
        assertThat(offers.at("/1/price").isNull()).isTrue();
        assertThat(get(null, "/api/prices?region=US").at("/games/0/price").asLong()).isEqualTo(2499);
    }

    @Test
    void aWishlistAlertFollowsTheWishlist() throws Exception {
        patch(ada, "/api/me/marks/hades", "{\"wishlist\": true}").is(200);
        answer("US", game(HADES, deal("Steam", 24.99, 24.99, "USD", null)), game(CELESTE, deal("Steam", 19.99, 19.99, "USD", null)));
        collect("US");
        long id = alert(ada, "{\"kind\": \"DROP\", \"region\": \"US\"}");
        assertThat(deals(ada)).as("the first look is no drop").isEmpty();
        answer("US", game(HADES, deal("Steam", 20.00, 24.99, "USD", null)), game(CELESTE, deal("Steam", 1.99, 19.99, "USD", null)));
        collect("US");
        assertThat(deals(ada)).containsExactly("Hades dropped to $20.00 at Steam from $24.99, 19% off.");
        // Muted: nothing is said, and unmuting doesn't bring up what was missed.
        patch(ada, "/api/me/alerts/" + id, "{\"muted\": true}").is(200);
        answer("US", game(HADES, deal("Steam", 10.00, 24.99, "USD", null)));
        collect("US");
        patch(ada, "/api/me/alerts/" + id, "{\"muted\": false}").is(200);
        collect("US");
        assertThat(deals(ada)).hasSize(1);
    }

    @Test
    void alertsBelongToOnePlayerAndAreChecked() throws Exception {
        get(null, "/api/me/alerts").is(401);
        long id = alert(ada, "{\"gameSlug\": \"hades\", \"kind\": \"TARGET\", \"threshold\": 1500, \"region\": \"US\", \"currency\": \"USD\"}");
        post(ada, "/api/me/alerts", "{\"gameSlug\": \"hades\", \"kind\": \"TARGET\", \"threshold\": 900, \"region\": \"US\", \"currency\": \"USD\"}").is(409);
        for (String wrong : new String[] {"{\"gameSlug\": \"hades\", \"kind\": \"TARGET\", \"threshold\": 0, \"region\": \"US\", \"currency\": \"USD\"}",
                "{\"kind\": \"TARGET\", \"threshold\": 100, \"region\": \"US\", \"currency\": \"USD\"}",
                "{\"gameSlug\": \"hades\", \"kind\": \"PERCENT\", \"threshold\": 100, \"region\": \"US\"}",
                "{\"gameSlug\": \"hades\", \"kind\": \"DROP\", \"region\": \"XX\"}", "{\"gameSlug\": \"hades\", \"kind\": \"NEVER\", \"region\": \"US\"}"}) {
            post(ada, "/api/me/alerts", wrong).is(400);
        }
        post(ada, "/api/me/alerts", "{\"gameSlug\": \"no-such-game\", \"kind\": \"DROP\", \"region\": \"US\"}").is(404);
        patch(ben, "/api/me/alerts/" + id, "{\"muted\": true}").is(404);
        delete(ben, "/api/me/alerts/" + id).is(404);
        assertThat(patch(ada, "/api/me/alerts/" + id, "{\"threshold\": 700}").is(200).at("/0/threshold").asLong()).isEqualTo(700);
        assertThat(delete(ada, "/api/me/alerts/" + id).is(200).json()).isEmpty();
    }

    @Test
    void theSourceIsAskedInBulkAndKeepsItsKey() throws Exception {
        answer("US", game(HADES, deal("Steam", 24.99, 24.99, "USD", null)));
        collect("US");
        collect("US");
        assertThat(FAKE.calls).filteredOn(call -> call.contains("/games/prices/v3")).hasSize(2);
        assertThat(FAKE.calls).noneMatch(call -> call.contains("deals-key"));
        assertThat(get(null, "/api/prices/hades").json().toString()).doesNotContain("deals-key");
    }
}
