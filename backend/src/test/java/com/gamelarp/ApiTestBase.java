package com.gamelarp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gamelarp.account.AppUserDetailsService;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Shared by the tests of the newer features: two players and short calls to the API as one of them. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
abstract class ApiTestBase {
    static final String PASSWORD = "Correct-Horse-1";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired JdbcClient db;
    @Autowired AppUserDetailsService accounts;

    UserDetails ada;
    UserDetails ben;

    /** An answer from the API. */
    record Answer(int status, JsonNode json) {
        Answer is(int expected) {
            assertThat(status).as("answer was %s", json).isEqualTo(expected);
            return this;
        }

        JsonNode at(String path) {
            return json.at(path);
        }

        String message() {
            return json.path("message").asText();
        }
    }

    private static boolean bigIds;

    @BeforeEach
    void twoPlayers() throws Exception {
        if (!bigIds) {
            // Ids from 1001 on. Below 128, comparing two boxed ids with == works by accident.
            db.sql("INSERT INTO users (id, username, email, password_hash) VALUES (1000, 'nobody', 'nobody@example.com', '-')").update();
            bigIds = true;
        }
        // Everything that belongs to a player goes with them; the rest is cleared here.
        db.sql("DELETE FROM users").update();
        for (String table : new String[] {"reviews", "threads", "replies", "reactions", "reports", "contact_messages",
                "catalog_games", "slug_aliases", "site_content", "announcements", "audit_log", "offers", "provider_games", "media"}) {
            db.sql("DELETE FROM " + table).update();
        }
        ada = register("ada");
        ben = register("ben");
    }

    UserDetails register(String name) throws Exception {
        call(null, "POST", "/api/auth/register", """
                {"username": "%s", "email": "%s@example.com", "password": "%s", "confirmPassword": "%s"}"""
                .formatted(name, name, PASSWORD, PASSWORD)).is(201);
        return accounts.loadUserByUsername(name + "@example.com");
    }

    long id(UserDetails player) {
        return ((com.gamelarp.account.AppUserDetails) player).getId();
    }

    Answer call(UserDetails as, String method, String path, String json) throws Exception {
        var request = MockMvcRequestBuilders.request(HttpMethod.valueOf(method), java.net.URI.create(path)).with(csrf());
        if (as != null) {
            request.with(user(as));
        }
        if (json != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(json);
        }
        var response = mvc.perform(request).andReturn().getResponse();
        String body = response.getContentAsString(StandardCharsets.UTF_8);
        boolean isJson = body.startsWith("{") || body.startsWith("[");
        return new Answer(response.getStatus(), isJson ? mapper.readTree(body) : mapper.valueToTree(body));
    }

    Answer get(UserDetails as, String path) throws Exception {
        return call(as, "GET", path, null);
    }

    Answer post(UserDetails as, String path, String json) throws Exception {
        return call(as, "POST", path, json);
    }

    Answer patch(UserDetails as, String path, String json) throws Exception {
        return call(as, "PATCH", path, json);
    }

    Answer put(UserDetails as, String path, String json) throws Exception {
        return call(as, "PUT", path, json);
    }

    Answer delete(UserDetails as, String path) throws Exception {
        return call(as, "DELETE", path, null);
    }

    JsonNode entry(UserDetails as, String slug) throws Exception {
        for (JsonNode e : get(as, "/api/library").is(200).json()) {
            if (e.path("gameSlug").asText().equals(slug)) {
                return e;
            }
        }
        return mapper.missingNode();
    }

    void track(UserDetails as, String slug, String status, int hours) throws Exception {
        post(as, "/api/library", """
                {"gameSlug": "%s", "status": "%s", "hoursPlayed": %d}""".formatted(slug, status, hours)).is(201);
    }
}
