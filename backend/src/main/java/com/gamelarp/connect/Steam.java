package com.gamelarp.connect;

import com.fasterxml.jackson.databind.JsonNode;
import com.gamelarp.web.Remote;
import com.gamelarp.web.Remote.Kind;
import com.gamelarp.web.Remote.Trouble;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Steam: the login proves whose account it is (OpenID, so no password or token reaches us), and the
 * Web API then tells what that account shows to everybody.
 * https://partner.steamgames.com/doc/features/auth and .../doc/webapi/IPlayerService
 */
@Component
class Steam implements Provider {
    private static final Pattern CLAIMED = Pattern.compile("https?://steamcommunity\\.com/openid/id/(\\d{17})");
    private static final String SPEC = "http://specs.openid.net/auth/2.0";

    record Owned(String id, String title, int minutes, Instant lastPlayed) {}

    record Achievement(String id, String name, Instant unlockedAt) {}

    /** The account exists, but its games aren't public. */
    static class Hidden extends RuntimeException {}

    private final Remote remote;
    private final String key;
    private final String loginUrl;
    private final String api;

    Steam(Remote remote, @Value("${gamelarp.steam.key}") String key, @Value("${gamelarp.steam.login-url}") String loginUrl,
          @Value("${gamelarp.steam.api-url}") String api) {
        this.remote = remote;
        this.key = key;
        this.loginUrl = loginUrl;
        this.api = api;
    }

    @Override
    public String name() {
        return "STEAM";
    }

    @Override
    public boolean configured() {
        return !key.isBlank();
    }

    /** Steam's login page needs no key. Only reading games does. */
    @Override
    public boolean logsIn() {
        return true;
    }

    @Override
    public URI loginPage(String returnTo, String state, String verifier) {
        URI back = URI.create(returnTo);
        Map<String, String> query = new LinkedHashMap<>();
        query.put("openid.ns", SPEC);
        query.put("openid.mode", "checkid_setup");
        query.put("openid.return_to", returnTo + "?state=" + state);
        query.put("openid.realm", back.getScheme() + "://" + back.getAuthority());
        query.put("openid.identity", SPEC + "/identifier_select");
        query.put("openid.claimed_id", SPEC + "/identifier_select");
        return URI.create(loginUrl + "?" + Remote.form(query));
    }

    @Override
    public Identity confirm(Map<String, String> query, String returnTo, String verifier) {
        if (!"id_res".equals(query.get("openid.mode"))) {
            throw new Trouble(Kind.DENIED, "You didn't allow it.", null);
        }
        Matcher claimed = CLAIMED.matcher(query.getOrDefault("openid.claimed_id", ""));
        List<String> signed = List.of(query.getOrDefault("openid.signed", "").split(","));
        if (!claimed.matches() || !signed.containsAll(List.of("claimed_id", "return_to", "op_endpoint", "response_nonce"))
                || !loginUrl.equals(query.get("openid.op_endpoint"))
                || !(returnTo + "?state=" + query.get("state")).equals(query.get("openid.return_to"))) {
            throw new Trouble(Kind.DENIED, "Steam's answer doesn't belong to this login.", null);
        }
        // Only Steam can say whether it really signed this.
        Map<String, String> check = new LinkedHashMap<>();
        query.forEach((name, value) -> {
            if (name.startsWith("openid.")) {
                check.put(name, value);
            }
        });
        check.put("openid.mode", "check_authentication");
        String verdict = new String(remote.bytes(Remote.post(loginUrl, check)), StandardCharsets.UTF_8);
        if (!verdict.lines().map(String::strip).toList().contains("is_valid:true")) {
            throw new Trouble(Kind.DENIED, "Steam didn't confirm this login.", null);
        }
        return new Identity(claimed.group(1), displayName(claimed.group(1)));
    }

    /** Nice to have: without it the connection works all the same. */
    private String displayName(String id) {
        try {
            return remote.json(Remote.get(api + "/ISteamUser/GetPlayerSummaries/v2/", query("steamids", id)))
                    .at("/response/players/0/personaname").asText(null);
        } catch (Trouble e) {
            return null;
        }
    }

    /**
     * Every game of the account. Steam leaves the count out when the list isn't public, and gives 0
     * for an account without games.
     */
    List<Owned> games(String id) {
        Map<String, String> query = query("steamid", id);
        query.put("include_appinfo", "true");
        query.put("include_played_free_games", "true");
        JsonNode answer = remote.json(Remote.get(api + "/IPlayerService/GetOwnedGames/v1/", query)).path("response");
        if (!answer.has("game_count")) {
            throw new Hidden();
        }
        List<Owned> games = new ArrayList<>();
        for (JsonNode game : answer.path("games")) {
            long played = game.path("rtime_last_played").asLong();
            games.add(new Owned(game.path("appid").asText(), game.path("name").asText(""), game.path("playtime_forever").asInt(),
                    played > 0 ? Instant.ofEpochSecond(played) : null));
        }
        return games;
    }

    /** Empty when the game has none, or when they aren't public. */
    List<Achievement> achievements(String id, String app) {
        Map<String, String> query = query("steamid", id);
        query.put("appid", app);
        query.put("l", "english");
        JsonNode stats;
        try {
            stats = remote.json(Remote.get(api + "/ISteamUserStats/GetPlayerAchievements/v1/", query)).path("playerstats");
        } catch (Trouble e) {
            if (e.passing()) {
                throw e;
            }
            return List.of();
        }
        List<Achievement> found = new ArrayList<>();
        for (JsonNode one : stats.path("achievements")) {
            String apiName = one.path("apiname").asText();
            boolean done = one.path("achieved").asInt() == 1;
            // Steam doesn't know the time of very old ones; then the start of its clock stands in.
            found.add(new Achievement(apiName, one.path("name").asText(apiName), done ? Instant.ofEpochSecond(Math.max(1, one.path("unlocktime").asLong())) : null));
        }
        return found;
    }

    private Map<String, String> query(String name, String value) {
        Map<String, String> query = new LinkedHashMap<>();
        query.put("key", key);
        query.put("format", "json");
        query.put(name, value);
        return query;
    }
}
