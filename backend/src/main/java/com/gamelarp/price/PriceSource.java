package com.gamelarp.price;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gamelarp.web.Remote;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.net.http.HttpRequest;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Currency;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * IsThereAnyDeal's API: https://github.com/IsThereAnyDeal/API. One id there is one edition of one
 * game; we ask with the Steam number, so every store's price is for that same edition.
 */
@Component
public class PriceSource {
    static final String NAME = "ITAD";
    private static final int STEAM = 61;
    private static final int CHUNK = 200;

    /** Amounts are in the currency's smallest unit. free: the price is 0 although it usually costs something. */
    record Deal(String id, String store, long price, long regular, String currency, String url, Instant endsAt) {}

    /** Free to keep for a while. The store can be missing. */
    record Gift(String id, String store, String url, Instant endsAt) {}

    private final Remote remote;
    private final ObjectMapper mapper;
    private final String key;
    private final String api;

    PriceSource(Remote remote, ObjectMapper mapper, @Value("${gamelarp.prices.key}") String key, @Value("${gamelarp.prices.api-url}") String api) {
        this.remote = remote;
        this.mapper = mapper;
        this.key = key;
        this.api = api;
    }

    boolean configured() {
        return !key.isBlank();
    }

    /** Their ids by Steam number. Games they don't know are left out. */
    Map<String, String> ids(Collection<String> apps) {
        Map<String, String> ids = new HashMap<>();
        for (List<String> some : chunks(apps.stream().map(app -> "app/" + app).toList())) {
            remote.json(post("/lookup/id/shop/" + STEAM + "/v1", some)).fields().forEachRemaining(found -> {
                if (found.getValue().isTextual()) {
                    ids.put(found.getKey().substring(4), found.getValue().asText());
                }
            });
        }
        return ids;
    }

    List<Deal> deals(String region, Collection<String> ids) {
        List<Deal> deals = new ArrayList<>();
        for (List<String> some : chunks(List.copyOf(ids))) {
            for (JsonNode game : remote.json(post("/games/prices/v3?country=" + region, some))) {
                for (JsonNode deal : game.path("deals")) {
                    String currency = deal.at("/price/currency").asText();
                    int digits = digits(currency);
                    if (digits >= 0 && deal.at("/price/amount").isNumber() && deal.at("/shop/name").isTextual()) {
                        long price = smallest(deal.at("/price/amount").decimalValue(), digits);
                        long regular = deal.at("/regular/amount").isNumber() ? smallest(deal.at("/regular/amount").decimalValue(), digits) : price;
                        deals.add(new Deal(game.path("id").asText(), deal.at("/shop/name").asText(), price, Math.max(price, regular), currency,
                                web(deal.path("url")), when(deal.path("expiry"))));
                    }
                }
            }
        }
        return deals;
    }

    List<Gift> gifts() {
        List<Gift> gifts = new ArrayList<>();
        for (JsonNode gift : remote.json(request("/games/giveaways/v1").GET())) {
            for (JsonNode game : gift.path("games")) {
                gifts.add(new Gift(game.path("id").asText(), gift.at("/shop/name").asText(null), web(gift.path("url")), when(gift.path("expiry"))));
            }
        }
        return gifts;
    }

    /** -1 for something that isn't a currency. */
    static int digits(String currency) {
        try {
            return Currency.getInstance(currency).getDefaultFractionDigits();
        } catch (IllegalArgumentException e) {
            return -1;
        }
    }

    private static long smallest(BigDecimal amount, int digits) {
        return amount.movePointRight(digits).setScale(0, RoundingMode.HALF_UP).longValueExact();
    }

    /** Their links stay as they are, but only links. */
    private static String web(JsonNode url) {
        return url.asText().startsWith("https://") && url.asText().length() <= 500 ? url.asText() : null;
    }

    private static Instant when(JsonNode time) {
        try {
            return time.isTextual() ? OffsetDateTime.parse(time.asText()).toInstant() : null;
        } catch (DateTimeParseException e) {
            return null;
        }
    }

    private HttpRequest.Builder post(String path, List<String> body) {
        return request(path).header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(mapper.valueToTree(body).toString()));
    }

    private HttpRequest.Builder request(String path) {
        return HttpRequest.newBuilder(URI.create(api + path)).header("ITAD-API-Key", key);
    }

    private static List<List<String>> chunks(List<String> all) {
        List<List<String>> chunks = new ArrayList<>();
        for (int from = 0; from < all.size(); from += CHUNK) {
            chunks.add(all.subList(from, Math.min(all.size(), from + CHUNK)));
        }
        return chunks;
    }
}
