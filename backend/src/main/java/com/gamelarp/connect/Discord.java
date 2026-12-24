package com.gamelarp.connect;

import com.fasterxml.jackson.databind.JsonNode;
import com.gamelarp.web.Remote;
import com.gamelarp.web.Remote.Trouble;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Who the player is on Discord, to log them in and to show on their profile if they want that. Showing a game as
 * their Discord status isn't possible from a website: that needs a program on their computer.
 * https://docs.discord.com/developers/topics/oauth2
 */
@Component
class Discord extends OAuth {
    private final String api;

    Discord(Remote remote, @Value("${gamelarp.discord.client-id}") String id, @Value("${gamelarp.discord.client-secret}") String secret,
            @Value("${gamelarp.discord.login-url}") String loginUrl, @Value("${gamelarp.discord.api-url}") String api) {
        super(remote, id, secret, loginUrl, "identify");
        this.api = api;
    }

    @Override
    public String name() {
        return "DISCORD";
    }

    @Override
    public boolean logsIn() {
        return configured();
    }

    @Override
    String tokenUrl() {
        return api + "/oauth2/token";
    }

    @Override
    Identity who(String token) {
        JsonNode me = remote.json(Remote.get(api + "/users/@me", Map.of()).header("Authorization", "Bearer " + token));
        return new Identity(me.path("id").asText(), me.path("username").asText(null));
    }

    @Override
    void giveBack(String token) {
        try {
            remote.bytes(Remote.post(api + "/oauth2/token/revoke", Map.of("token", token)).header("Authorization", basic()));
        } catch (Trouble e) {
            // It runs out by itself, and it isn't stored anywhere.
        }
    }
}
