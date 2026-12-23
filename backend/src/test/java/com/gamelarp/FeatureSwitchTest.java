package com.gamelarp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;

import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Accounts and the library as they always were, with every newer part switched off. */
@TestPropertySource(properties = "FEATURES=false")
class FeatureSwitchTest extends AccountAndLibraryTest {

    @Test
    void theNewPartsAreGone() throws Exception {
        assertThat(mvc.perform(MockMvcRequestBuilders.get("/api/features")).andReturn().getResponse().getContentAsString())
                .doesNotContain("true").contains("\"library\":false", "\"prices\":false");
        for (Map.Entry<String, String> call : Map.ofEntries(Map.entry("GET /api/me/shelf", "PLAYER"), Map.entry("GET /api/me/pc", "PLAYER"),
                Map.entry("GET /api/me/events", "PLAYER"), Map.entry("GET /api/me/picks", "PLAYER"), Map.entry("GET /api/me/settings", "PLAYER"),
                Map.entry("GET /api/me/notifications", "PLAYER"), Map.entry("GET /api/me/people", "PLAYER"), Map.entry("GET /api/me/connections", "PLAYER"),
                Map.entry("GET /api/me/alerts", "PLAYER"), Map.entry("GET /api/prices", "PLAYER"), Map.entry("GET /api/admin/messages", "ADMIN"),
                Map.entry("GET /api/admin/metadata", "ADMIN"), Map.entry("GET /api/ratings", "PLAYER")).entrySet()) {
            String[] parts = call.getKey().split(" ");
            var response = mvc.perform(MockMvcRequestBuilders.request(HttpMethod.valueOf(parts[0]), parts[1]).with(csrf()).with(user("ada").roles(call.getValue())))
                    .andReturn().getResponse();
            assertThat(response.getStatus()).as(call.getKey()).isEqualTo(404);
            assertThat(response.getContentAsString()).as(call.getKey()).contains("switched off");
        }
    }
}
