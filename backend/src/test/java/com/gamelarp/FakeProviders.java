package com.gamelarp;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.function.BiConsumer;
import javax.imageio.ImageIO;

/**
 * Stands in for Steam, Discord, Epic, IGDB and IsThereAnyDeal in tests, with answers shaped like
 * their documentation. Made-up data: it never ends up in the site. main() runs it for the browser
 * tests, see docs/gamelarp-expansion.md.
 */
public class FakeProviders {
    public static final String STEAM_ID = "76561190000000001";

    /** What the next calls get: OK, HIDDEN, DOWN, SLOW, BUSY or DENIED. */
    public volatile String mood = "OK";
    public volatile String steamId = STEAM_ID;
    public volatile String steamGames = "[]";
    public final Map<String, String> achievements = new LinkedHashMap<>();
    public volatile String discordUser = "{\"id\": \"555\", \"username\": \"ada_plays\", \"global_name\": \"Ada\"}";
    public volatile String igdbGames = "[]";
    /** Steam number to IsThereAnyDeal's id, their price answer by country, and the giveaways. */
    public final Map<String, String> dealIds = new LinkedHashMap<>();
    public final Map<String, String> prices = new LinkedHashMap<>();
    public volatile String giveaways = "[]";
    /** "GET /path?query" or "POST /path body", in order. */
    public final List<String> calls = new CopyOnWriteArrayList<>();

    /** Every visit to a login page is somebody new, so the browser tests can run again and again. */
    private boolean newPeople;
    /** After GET /stay the next visit is by the same person as the last one. */
    private volatile boolean same;
    private final HttpServer server;

    public FakeProviders(int port) throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);
        server.setExecutor(Executors.newCachedThreadPool(task -> {
            Thread thread = new Thread(task);
            thread.setDaemon(true);
            return thread;
        }));
        server.createContext("/", this::answer);
        server.start();
    }

    /** Serves one example account until it is stopped: java ... com.gamelarp.FakeProviders 8199 */
    public static void main(String[] args) throws Exception {
        FakeProviders fake = new FakeProviders(Integer.parseInt(args[0]));
        fake.newPeople = true;
        fake.steamGames = """
                [{"appid": 1145360, "name": "Hades", "playtime_forever": 1510, "rtime_last_played": 1766000000},
                 {"appid": 1245620, "name": "ELDEN RING", "playtime_forever": 3130, "rtime_last_played": 1765000000},
                 {"appid": 504230, "name": "Celeste", "playtime_forever": 0},
                 {"appid": 1332010, "name": "Stray", "playtime_forever": 340, "rtime_last_played": 1750000000},
                 {"appid": 211420, "name": "DARK SOULS", "playtime_forever": 600, "rtime_last_played": 1500000000},
                 {"appid": 999999, "name": "A Game GameLarp Lacks", "playtime_forever": 5, "rtime_last_played": 1500000000}]""";
        fake.achievements.put("1145360", """
                [{"apiname": "A1", "achieved": 1, "unlocktime": 1700000000, "name": "Is There No Escape?"},
                 {"apiname": "A2", "achieved": 0, "unlocktime": 0, "name": "Skelly's Last Lamentation"}]""");
        fake.igdbGames = """
                [{"id": 7, "name": "Journey Test Game", "url": "https://www.igdb.com/games/journey-test-game", "summary": "A made-up game that only exists in tests, with a summary.",
                  "first_release_date": 1700000000, "cover": {"id": 1, "image_id": "co1abc"},
                  "screenshots": [{"id": 1, "image_id": "sc1"}, {"id": 2, "image_id": "sc2"}], "platforms": [{"id": 6, "name": "PC (Microsoft Windows)"}],
                  "game_modes": [{"id": 1, "name": "Single player"}], "involved_companies": [{"developer": true, "company": {"id": 3, "name": "Test Studio"}}],
                  "external_games": [{"id": 9, "url": "https://store.steampowered.com/app/4242"}]}]""";
        fake.dealIds.put("1145360", "id-hades");
        fake.dealIds.put("504230", "id-celeste");
        fake.sell("24.99");
        System.out.println("--gamelarp.prices.every=3s");
        fake.configure((name, value) -> System.out.println("--" + name + "=" + value));
        // The tests change what it answers through GET /mood?DOWN and so on.
        Thread.currentThread().join();
    }

    /** Hades and Celeste in two countries. /sell?9.99 changes what Hades costs in the US. */
    private void sell(String price) {
        String deal = "{\"shop\": {\"id\": 1, \"name\": \"%s\"}, \"price\": {\"amount\": %s, \"currency\": \"%s\"}, \"regular\": {\"amount\": %s, \"currency\": \"%s\"}, "
                + "\"expiry\": null, \"url\": \"https://example.com/%s\"}";
        String games = "[{\"id\": \"id-hades\", \"deals\": [%s, %s]}, {\"id\": \"id-celeste\", \"deals\": [%s]}]";
        prices.put("US", games.formatted(deal.formatted("Steam", price, "USD", "24.99", "USD", "steam"), deal.formatted("GOG", "24.99", "USD", "24.99", "USD", "gog"),
                deal.formatted("Steam", "19.99", "USD", "19.99", "USD", "steam")));
        prices.put("PK", games.formatted(deal.formatted("Steam", "9.99", "USD", "9.99", "USD", "steam"), deal.formatted("GOG", "4.99", "USD", "9.99", "USD", "gog"),
                deal.formatted("Steam", "5.99", "USD", "5.99", "USD", "steam")));
    }

    public String url() {
        return "http://127.0.0.1:" + server.getAddress().getPort();
    }

    /** The settings that point the server here. */
    public void configure(BiConsumer<String, String> set) {
        set.accept("gamelarp.steam.key", "steam-key");
        set.accept("gamelarp.steam.login-url", url() + "/openid/login");
        set.accept("gamelarp.steam.api-url", url() + "/steam");
        for (String provider : new String[] {"discord", "epic", "igdb"}) {
            set.accept("gamelarp." + provider + ".client-id", provider + "-id");
            set.accept("gamelarp." + provider + ".client-secret", provider + "-secret");
            set.accept("gamelarp." + provider + ".login-url", url() + "/" + provider + "/login");
            set.accept("gamelarp." + provider + ".api-url", url() + "/" + provider);
        }
        set.accept("gamelarp.igdb.image-url", url() + "/igdb/image");
        set.accept("gamelarp.prices.key", "deals-key");
        set.accept("gamelarp.prices.api-url", url() + "/deals");
        // Far less than on the real site, and still enough for a busy computer.
        set.accept("gamelarp.remote-timeout", "3s");
    }

    /** What Steam adds to the return address after a login. */
    public Map<String, String> steamAnswer(String returnTo) {
        Map<String, String> query = new LinkedHashMap<>();
        query.put("openid.ns", "http://specs.openid.net/auth/2.0");
        query.put("openid.mode", "id_res");
        query.put("openid.op_endpoint", url() + "/openid/login");
        query.put("openid.claimed_id", "https://steamcommunity.com/openid/id/" + steamId);
        query.put("openid.identity", "https://steamcommunity.com/openid/id/" + steamId);
        query.put("openid.return_to", returnTo);
        query.put("openid.response_nonce", "2026-12-23T00:00:00Zabc");
        query.put("openid.assoc_handle", "1234567890");
        query.put("openid.signed", "signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle");
        query.put("openid.sig", "real");
        return query;
    }

    private void answer(HttpExchange exchange) throws IOException {
        String path = exchange.getRequestURI().getPath();
        String query = exchange.getRequestURI().getRawQuery();
        String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
        calls.add(exchange.getRequestMethod() + " " + path + (query == null ? "" : "?" + query) + (body.isEmpty() ? "" : " " + body));
        Map<String, String> fields = fields(query);
        boolean visit = newPeople && path.endsWith("/login") && query != null;
        if (visit && same) {
            same = false;
        } else if (visit) {
            long number = System.nanoTime() % 1_000_000_000L;
            steamId = "76561190%09d".formatted(number);
            // Staff decide about a number once, so the title to decide about gets a new one.
            steamGames = steamGames.replaceAll("\\d+(, \"name\": \"DARK SOULS\")", number + "$1");
            discordUser = "{\"id\": \"%d\", \"username\": \"player_%d\"}".formatted(number, number);
        }
        boolean post = exchange.getRequestMethod().equals("POST");
        // Browser journeys run side by side: the one that takes Steam down must not stop the prices.
        boolean login = path.equals("/mood") || path.equals("/stay") || path.equals("/sell") || path.endsWith("/login") || path.endsWith("/token") || path.contains("GetPlayerSummaries")
                || newPeople && path.startsWith("/deals");
        if (!login && mood.equals("SLOW")) {
            pause(4000);
        }
        if (!login && !mood.equals("OK") && !mood.equals("HIDDEN")) {
            if (mood.equals("BUSY")) {
                exchange.getResponseHeaders().add("Retry-After", "600");
            }
            send(exchange, mood.equals("BUSY") ? 429 : mood.equals("DENIED") ? 401 : 503, "text/html", "<html>no</html>".getBytes(StandardCharsets.UTF_8));
            return;
        }
        switch (path) {
            case "/mood" -> {
                mood = query;
                json(exchange, "{}");
            }
            case "/stay" -> {
                same = true;
                json(exchange, "{}");
            }
            case "/sell" -> {
                sell(query);
                json(exchange, "{}");
            }
            case "/openid/login" -> {
                if (post) {
                    Map<String, String> sent = fields(body);
                    boolean good = "real".equals(sent.get("openid.sig")) && "check_authentication".equals(sent.get("openid.mode"));
                    send(exchange, 200, "text/plain", ("ns:http://specs.openid.net/auth/2.0\nis_valid:" + good + "\n").getBytes(StandardCharsets.UTF_8));
                } else {
                    redirect(exchange, fields.get("openid.return_to"), steamAnswer(fields.get("openid.return_to")));
                }
            }
            case "/steam/ISteamUser/GetPlayerSummaries/v2/" -> json(exchange, "{\"response\": {\"players\": [{\"steamid\": \"" + steamId + "\", \"personaname\": \"Ada on Steam\"}]}}");
            case "/steam/IPlayerService/GetOwnedGames/v1/" -> json(exchange, mood.equals("HIDDEN") ? "{\"response\": {}}"
                    : "{\"response\": {\"game_count\": " + (steamGames.equals("[]") ? 0 : 1) + ", \"games\": " + steamGames + "}}");
            case "/steam/ISteamUserStats/GetPlayerAchievements/v1/" -> json(exchange, achievements.containsKey(fields.get("appid"))
                    ? "{\"playerstats\": {\"success\": true, \"achievements\": " + achievements.get(fields.get("appid")) + "}}"
                    : "{\"playerstats\": {\"success\": true}}");
            case "/discord/login", "/epic/login" -> redirect(exchange, fields.get("redirect_uri"), Map.of("code", "good-code", "state", fields.get("state")));
            case "/discord/oauth2/token", "/epic/token" -> {
                if (!"good-code".equals(fields(body).get("code"))) {
                    send(exchange, 400, "application/json", "{\"error\": \"invalid_grant\"}".getBytes(StandardCharsets.UTF_8));
                } else {
                    json(exchange, "{\"access_token\": \"secret-token\", \"token_type\": \"Bearer\", \"expires_in\": 3600, \"scope\": \"identify\"}");
                }
            }
            case "/discord/users/@me" -> json(exchange, discordUser);
            case "/discord/oauth2/token/revoke" -> json(exchange, "{}");
            case "/epic/userInfo" -> json(exchange, "{\"sub\": \"epic-1\", \"preferred_username\": \"AdaEpic\"}");
            case "/igdb/login" -> json(exchange, "{\"access_token\": \"igdb-token\", \"expires_in\": 5000000, \"token_type\": \"bearer\"}");
            case "/igdb/games" -> json(exchange, igdbGames);
            case "/deals/lookup/id/shop/61/v1" -> json(exchange, lookup(body));
            case "/deals/games/prices/v3" -> json(exchange, prices.getOrDefault(fields.get("country"), "[]"));
            case "/deals/games/giveaways/v1" -> json(exchange, giveaways);
            default -> {
                if (path.startsWith("/igdb/image/")) {
                    var out = new ByteArrayOutputStream();
                    ImageIO.write(new BufferedImage(640, 360, BufferedImage.TYPE_INT_RGB), "jpg", out);
                    send(exchange, 200, "image/jpeg", out.toByteArray());
                } else {
                    send(exchange, 404, "text/plain", new byte[0]);
                }
            }
        }
    }

    /** ["app/220"] to {"app/220": "id"}, null for what they don't know. */
    private String lookup(String body) {
        StringBuilder out = new StringBuilder("{");
        for (String quoted : body.replaceAll("[\\[\\]\\s]", "").split(",")) {
            String id = dealIds.get(quoted.replaceAll("\"|app/", ""));
            out.append(out.length() > 1 ? "," : "").append(quoted).append(":").append(id == null ? "null" : "\"" + id + "\"");
        }
        return out.append("}").toString();
    }

    private static void redirect(HttpExchange exchange, String to, Map<String, String> query) throws IOException {
        StringBuilder url = new StringBuilder(to);
        query.forEach((name, value) -> url.append(url.indexOf("?") < 0 ? "?" : "&").append(name).append("=").append(URLEncoder.encode(value, StandardCharsets.UTF_8)));
        exchange.getResponseHeaders().add("Location", url.toString());
        send(exchange, 302, "text/plain", new byte[0]);
    }

    private static void json(HttpExchange exchange, String json) throws IOException {
        send(exchange, 200, "application/json", json.getBytes(StandardCharsets.UTF_8));
    }

    private static void send(HttpExchange exchange, int status, String type, byte[] body) throws IOException {
        exchange.getResponseHeaders().add("Content-Type", type);
        exchange.sendResponseHeaders(status, body.length == 0 ? -1 : body.length);
        if (body.length > 0) {
            exchange.getResponseBody().write(body);
        }
        exchange.close();
    }

    private static Map<String, String> fields(String query) {
        Map<String, String> fields = new LinkedHashMap<>();
        for (String part : query == null || !query.contains("=") ? new String[0] : query.split("&")) {
            String[] pair = part.split("=", 2);
            fields.put(URLDecoder.decode(pair[0], StandardCharsets.UTF_8), URLDecoder.decode(pair[1], StandardCharsets.UTF_8));
        }
        return fields;
    }

    private static void pause(long millis) {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
