package com.gamelarp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import com.fasterxml.jackson.databind.JsonNode;
import com.gamelarp.account.TwoFactor;
import jakarta.servlet.http.Cookie;
import java.net.URI;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Logging in and signing up with Steam and Discord, with nothing but the browser's cookie. */
class ProviderLoginTest extends ProviderTestBase {
    @Autowired TwoFactor twoFactor;

    private Cookie session;

    @BeforeEach
    void newBrowser() {
        session = null;
        FAKE.mood = "OK";
        FAKE.steamId = FakeProviders.STEAM_ID;
    }

    private Answer send(String method, String path, String json) throws Exception {
        var request = MockMvcRequestBuilders.request(HttpMethod.valueOf(method), URI.create(path)).with(csrf());
        if (session != null) {
            request.cookie(session);
        }
        if (json != null) {
            request.contentType("application/json").content(json);
        }
        var response = mvc.perform(request).andReturn().getResponse();
        if (response.getCookie("SESSION") != null) {
            session = response.getCookie("SESSION");
        }
        String body = response.getHeader("Location") == null ? response.getContentAsString() : "{\"to\": \"" + response.getHeader("Location") + "\"}";
        return new Answer(response.getStatus(), body.isEmpty() ? mapper.missingNode() : mapper.readTree(body));
    }

    /** Presses "Continue with ..." and logs in there. Returns where the browser ends up. */
    private String visit(String provider, Map<String, String> changed) throws Exception {
        String url = send("POST", "/api/auth/with/" + provider + "/start", "{\"next\": \"/next?a=1&b=2\"}").is(200).at("/url").asText();
        Map<String, String> answer = answer(provider, query(URI.create(url)));
        answer.putAll(changed);
        StringBuilder back = new StringBuilder("/api/connections/" + provider + "/return?");
        answer.forEach((name, value) -> back.append(name).append('=').append(java.net.URLEncoder.encode(value, java.nio.charset.StandardCharsets.UTF_8)).append('&'));
        Cookie before = session;
        String to = send("GET", back.toString(), null).is(303).at("/to").asText().replace("http://localhost:8090", "");
        // The same address again never works, in this browser or in another one.
        Cookie after = session;
        for (Cookie one : new Cookie[] {before, after, null}) {
            session = one;
            send("GET", back.toString(), null).is(303);
            assertThat(one == after || !send("GET", "/api/auth/me", null).at("/authenticated").asBoolean()).isTrue();
        }
        session = after;
        return to;
    }

    private JsonNode me() throws Exception {
        return send("GET", "/api/auth/me", null).is(200).json();
    }

    private void link(com.gamelarp.account.AppUserDetails player, String provider, String externalId) {
        db.sql("INSERT INTO connections (user_id, provider, external_id) VALUES (?, ?, ?)").params(player.getId(), provider, externalId).update();
    }

    private com.gamelarp.account.AppUserDetails ada() {
        return (com.gamelarp.account.AppUserDetails) ada;
    }

    @Test
    void somebodyNewPicksANameAndComesBackLater() throws Exception {
        assertThat(send("GET", "/api/auth/with", null).json().toString()).isEqualTo("[\"STEAM\",\"DISCORD\"]");
        send("GET", "/api/auth/with/visitor", null).is(410);
        send("POST", "/api/auth/with/epic/start", "{}").is(409);
        assertThat(visit("steam", Map.of())).isEqualTo("/login?provider=steam&step=finish&next=%2Fnext%3Fa%3D1%26b%3D2");
        assertThat(me().path("authenticated").asBoolean()).isFalse();
        JsonNode who = send("GET", "/api/auth/with/visitor", null).is(200).json();
        assertThat(who.path("name").asText()).isEqualTo("Ada on Steam");
        assertThat(who.path("needs").asText()).isEqualTo("USERNAME");
        send("POST", "/api/auth/with/finish", "{}").is(400);
        send("POST", "/api/auth/with/finish", "{\"username\": \"no spaces\"}").is(400);
        send("POST", "/api/auth/with/finish", "{\"username\": \"BEN\"}").is(409);
        String old = session.getValue();
        assertThat(send("POST", "/api/auth/with/finish", "{\"username\": \"cleo\"}").is(200).at("/email").isNull()).isTrue();
        assertThat(session.getValue()).as("the session number changes with the login").isNotEqualTo(old);
        assertThat(me().at("/user/username").asText()).isEqualTo("cleo");
        send("GET", "/api/library", null).is(200);
        send("GET", "/api/auth/with/visitor", null).is(410);
        send("GET", "/api/me/account/export", null).is(200);

        session = null;
        assertThat(visit("steam", Map.of())).isEqualTo("/login?provider=steam&next=%2Fnext%3Fa%3D1%26b%3D2");
        assertThat(me().at("/user/username").asText()).isEqualTo("cleo");
        // Another Steam account is another person.
        session = null;
        FAKE.steamId = "76561190000000002";
        assertThat(visit("steam", Map.of())).contains("step=finish");
        assertThat(db.sql("SELECT COUNT(*) FROM users WHERE email IS NULL").query(Integer.class).single()).isEqualTo(1);
    }

    @Test
    void forgedAnswersLogNobodyIn() throws Exception {
        link(ada(), "STEAM", FakeProviders.STEAM_ID);
        for (Map<String, String> bad : List.of(Map.of("openid.sig", "forged"), Map.of("state", "guessed"), Map.of("openid.mode", "cancel"),
                Map.of("openid.op_endpoint", "https://fake.example/"))) {
            session = null;
            assertThat(visit("steam", bad)).contains(bad.containsKey("state") ? "outcome=expired" : "outcome=denied");
            assertThat(me().path("authenticated").asBoolean()).isFalse();
        }
        FAKE.mood = "OK";
        session = null;
        assertThat(visit("discord", Map.of("code", "bad-code"))).contains("outcome=");
        assertThat(me().path("authenticated").asBoolean()).isFalse();
    }

    @Test
    void twoFactorAndSuspensionCountHereToo() throws Exception {
        link(ada(), "DISCORD", "555");
        List<String> codes = twoFactor.enable(ada().getId(), "00112233445566778899aabbccddeeff00112233", 1);
        assertThat(visit("discord", Map.of())).contains("step=finish");
        assertThat(me().path("authenticated").asBoolean()).isFalse();
        assertThat(send("GET", "/api/auth/with/visitor", null).at("/needs").asText()).isEqualTo("CODE");
        send("POST", "/api/auth/with/finish", "{\"username\": \"cleo\"}").is(403);
        send("POST", "/api/auth/with/finish", "{\"code\": \"000000\"}").is(403);
        assertThat(me().path("authenticated").asBoolean()).isFalse();
        assertThat(send("POST", "/api/auth/with/finish", "{\"code\": \"" + codes.get(0) + "\"}").is(200).at("/username").asText()).isEqualTo("ada");
        assertThat(me().at("/user/username").asText()).isEqualTo("ada");

        session = null;
        visit("discord", Map.of());
        db.sql("UPDATE users SET suspended_at = CURRENT_TIMESTAMP(6) WHERE id = ?").param(ada().getId()).update();
        send("POST", "/api/auth/with/finish", "{\"code\": \"" + codes.get(1) + "\"}").is(410);
        session = null;
        assertThat(visit("discord", Map.of())).contains("outcome=suspended");
        assertThat(me().path("authenticated").asBoolean()).isFalse();
    }

    @Test
    void withoutAPasswordTheLastWayInStays() throws Exception {
        visit("steam", Map.of());
        send("POST", "/api/auth/with/finish", "{\"username\": \"cleo\"}").is(200);
        assertThat(send("GET", "/api/me/account", null).at("/password").asBoolean()).isFalse();
        send("DELETE", "/api/me/connections/steam", null).is(409);
        send("POST", "/api/me/account/password", "{\"password\": \"Correct-Horse-2\", \"confirmPassword\": \"Correct-Horse-2\"}").is(409);
        send("POST", "/api/auth/login?email=%23" + db.sql("SELECT id FROM users WHERE username = 'cleo'").query(Long.class).single() + "&password=x", null).is(401);

        String login = "{\"email\": \"%s\", \"password\": \"Correct-Horse-2\", \"confirmPassword\": \"Correct-Horse-2\"}";
        send("POST", "/api/me/account/login", login.formatted("Ben@example.com")).is(409);
        send("POST", "/api/me/account/login", login.formatted("Cleo@example.com")).is(200);
        assertThat(send("GET", "/api/me/account", null).at("/user/email").asText()).isEqualTo("cleo@example.com");
        send("POST", "/api/me/account/login", login.formatted("other@example.com")).is(403);
        // Now the password is asked for again, and Steam may go.
        send("POST", "/api/me/account/sessions/end", "{}").is(403);
        send("DELETE", "/api/me/connections/steam", null).is(200);
        session = null;
        send("POST", "/api/auth/login?email=cleo@example.com&password=Correct-Horse-2", null).is(200);
        assertThat(me().at("/user/username").asText()).isEqualTo("cleo");
        session = null;
        assertThat(visit("steam", Map.of())).contains("step=finish");
    }

    @Test
    void withoutAPasswordOnlyAFreshLoginMayChangeTheAccount() throws Exception {
        visit("steam", Map.of());
        send("POST", "/api/auth/with/finish", "{\"username\": \"cleo\"}").is(200);
        send("PUT", "/api/me/account/username", "{\"username\": \"cleo_2\"}").is(200);
        // The same player in a session that didn't just come from Steam.
        var cleo = accounts.current(db.sql("SELECT id FROM users WHERE username = 'cleo_2'").query(Long.class).single());
        assertThat(put(cleo, "/api/me/account/username", "{\"username\": \"cleo_3\"}").is(403).message()).contains("Log out and come back");
        post(cleo, "/api/me/account/delete", "{\"username\": \"cleo_2\"}").is(403);
        send("POST", "/api/me/account/delete", "{\"username\": \"cleo_2\"}").is(204);
        assertThat(me().path("authenticated").asBoolean()).isFalse();
    }

    @Test
    void aLoginBringsTheGamesUpToDate() throws Exception {
        link(ada(), "STEAM", FakeProviders.STEAM_ID);
        visit("steam", Map.of());
        assertThat(db.sql("SELECT COUNT(*) FROM sync_jobs").query(Integer.class).single()).isZero();
        db.sql("UPDATE connections SET importing = TRUE, auto_sync = TRUE").update();
        session = null;
        visit("steam", Map.of());
        assertThat(db.sql("SELECT COUNT(*) FROM sync_jobs").query(Integer.class).single()).isEqualTo(1);
    }
}
