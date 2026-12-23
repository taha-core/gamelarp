package com.gamelarp.connect;

import com.fasterxml.jackson.databind.JsonNode;
import com.gamelarp.web.Remote;
import com.gamelarp.web.Remote.Kind;
import com.gamelarp.web.Remote.Trouble;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;

/** The login both Discord and Epic use. Only who the player is gets read; the token isn't kept. */
abstract class OAuth implements Provider {
    protected final Remote remote;
    private final String id;
    private final String secret;
    private final String loginUrl;
    private final String scope;

    OAuth(Remote remote, String id, String secret, String loginUrl, String scope) {
        this.remote = remote;
        this.id = id;
        this.secret = secret;
        this.loginUrl = loginUrl;
        this.scope = scope;
    }

    abstract String tokenUrl();

    abstract Identity who(String token);

    /** Tells the provider that the token is no longer needed, where it offers that. */
    void giveBack(String token) {}

    @Override
    public boolean configured() {
        return !id.isBlank() && !secret.isBlank();
    }

    @Override
    public URI loginPage(String returnTo, String state, String verifier) {
        Map<String, String> query = new LinkedHashMap<>();
        query.put("response_type", "code");
        query.put("client_id", id);
        query.put("scope", scope);
        query.put("redirect_uri", returnTo);
        query.put("state", state);
        query.put("code_challenge", challenge(verifier));
        query.put("code_challenge_method", "S256");
        return URI.create(loginUrl + "?" + Remote.form(query));
    }

    @Override
    public Identity confirm(Map<String, String> query, String returnTo, String verifier) {
        String code = query.get("code");
        if (code == null) {
            throw new Trouble(Kind.DENIED, "You didn't allow it.", null);
        }
        Map<String, String> fields = new LinkedHashMap<>();
        fields.put("grant_type", "authorization_code");
        fields.put("code", code);
        fields.put("redirect_uri", returnTo);
        fields.put("code_verifier", verifier);
        JsonNode answer = remote.json(Remote.post(tokenUrl(), fields).header("Authorization", basic()));
        String token = answer.path("access_token").asText();
        if (token.isEmpty()) {
            throw new Trouble(Kind.ODD, "It gave an unexpected answer.", null);
        }
        Identity who = who(token);
        if (who.id().isEmpty()) {
            throw new Trouble(Kind.ODD, "It gave an unexpected answer.", null);
        }
        giveBack(token);
        return who;
    }

    protected String basic() {
        return "Basic " + Base64.getEncoder().encodeToString((id + ":" + secret).getBytes(StandardCharsets.UTF_8));
    }

    private static String challenge(String verifier) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(hash);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
