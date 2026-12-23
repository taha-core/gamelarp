package com.gamelarp.connect;

import com.fasterxml.jackson.databind.JsonNode;
import com.gamelarp.web.Remote;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Who the player is at Epic. Epic gives other sites no list of the games somebody owns, so those
 * come in through a file instead. https://dev.epicgames.com/docs/web-api-ref/authentication
 */
@Component
class Epic extends OAuth {
    private final String api;

    Epic(Remote remote, @Value("${gamelarp.epic.client-id}") String id, @Value("${gamelarp.epic.client-secret}") String secret,
         @Value("${gamelarp.epic.login-url}") String loginUrl, @Value("${gamelarp.epic.api-url}") String api) {
        super(remote, id, secret, loginUrl, "basic_profile");
        this.api = api;
    }

    @Override
    public String name() {
        return "EPIC";
    }

    @Override
    String tokenUrl() {
        return api + "/token";
    }

    @Override
    Identity who(String token) {
        JsonNode me = remote.json(Remote.get(api + "/userInfo", Map.of()).header("Authorization", "Bearer " + token));
        return new Identity(me.path("sub").asText(), me.path("preferred_username").asText(null));
    }
}
