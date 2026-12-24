package com.gamelarp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.gamelarp.catalog.GameCatalog;
import java.time.LocalDateTime;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ApiTest {

    private static final String VALID_REVIEW = """
            {"rating": 5, "vibe": "🔥 Peak", "authorName": "  Tarnished  ", "hoursPlayed": 120,
             "body": "Hard, fair and endlessly rewarding to explore.", "containsSpoilers": false}
            """;

    @Autowired MockMvc mvc;
    @Autowired JdbcClient db;
    @Autowired GameCatalog catalog;

    @BeforeEach
    void clean() {
        db.sql("DELETE FROM reviews").update();
        db.sql("DELETE FROM contact_messages").update();
    }

    private int count(String table) {
        return db.sql("SELECT COUNT(*) FROM " + table).query(Integer.class).single();
    }

    @Test
    void readsEveryGameFromTheSharedCatalog() {
        assertThat(catalog.size()).isEqualTo(1318);
        assertThat(catalog.contains("elden-ring")).isTrue();
        assertThat(catalog.contains("not-a-game")).isFalse();
    }

    @Test
    void savesAReviewAndListsItTrimmedWithCamelCaseFields() throws Exception {
        mvc.perform(post("/api/games/elden-ring/reviews").with(csrf()).contentType(MediaType.APPLICATION_JSON).content(VALID_REVIEW))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").isNumber())
                .andExpect(jsonPath("$.authorName").value("Tarnished"));

        mvc.perform(get("/api/games/elden-ring/reviews"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].gameSlug").value("elden-ring"))
                .andExpect(jsonPath("$[0].rating").value(5))
                .andExpect(jsonPath("$[0].vibe").value("🔥 Peak"))
                .andExpect(jsonPath("$[0].authorName").value("Tarnished"))
                .andExpect(jsonPath("$[0].hoursPlayed").value(120))
                .andExpect(jsonPath("$[0].containsSpoilers").value(false))
                .andExpect(jsonPath("$[0].createdAt").isString())
                .andExpect(jsonPath("$[0].published").doesNotExist());

        mvc.perform(get("/api/games/balatro/reviews")).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void listsNewestFirstAndHidesUnpublishedReviews() throws Exception {
        saveReview("Older review", "2026-01-01T00:00:00", true);
        saveReview("Newer review", "2026-06-01T00:00:00", true);
        saveReview("Hidden review", "2026-07-01T00:00:00", false);

        mvc.perform(get("/api/games/elden-ring/reviews"))
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].authorName").value("Newer review"))
                .andExpect(jsonPath("$[1].authorName").value("Older review"));
    }

    @Test
    void hoursPlayedIsOptional() throws Exception {
        String body = VALID_REVIEW.replace("\"hoursPlayed\": 120", "\"hoursPlayed\": null");
        mvc.perform(post("/api/games/elden-ring/reviews").with(csrf()).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.hoursPlayed").value(nullValue()));
    }

    @Test
    void refusesInvalidReviewsWithTheSiteMessages() throws Exception {
        expectReviewError(VALID_REVIEW.replace("\"rating\": 5", "\"rating\": 6"), "Pick a star rating from 1 to 5.");
        expectReviewError(VALID_REVIEW.replace("🔥 Peak", "Great"), "Pick a vibe tag for your review.");
        expectReviewError(VALID_REVIEW.replace("  Tarnished  ", "   "), "Enter a name or handle (1–40 characters).");
        expectReviewError(VALID_REVIEW.replace("  Tarnished  ", "x".repeat(41)), "Enter a name or handle (1–40 characters).");
        expectReviewError(VALID_REVIEW.replace("120", "10000"), "Hours played must be a whole number between 0 and 9999.");
        expectReviewError(VALID_REVIEW.replace("Hard, fair and endlessly rewarding to explore.", "   too short    "),
                "Write at least 20 characters (max 1200) for your review.");
        expectReviewError("{not json", "The request body is not valid JSON for this form.");
        assertThat(count("reviews")).isZero();
    }

    @Test
    void unknownGamesAre404() throws Exception {
        mvc.perform(get("/api/games/not-a-game/reviews"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("There is no game called \"not-a-game\"."));
        mvc.perform(post("/api/games/not-a-game/reviews").with(csrf()).contentType(MediaType.APPLICATION_JSON).content(VALID_REVIEW))
                .andExpect(status().isNotFound());
        assertThat(count("reviews")).isZero();
    }

    @Test
    void savesContactMessages() throws Exception {
        mvc.perform(post("/api/contact").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\": \" Ada \", \"email\": \"ada@example.com\", \"message\": \"Love the site!\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.message").isString());
        assertThat(db.sql("SELECT CONCAT(name, '|', email, '|', message) FROM contact_messages").query(String.class).list())
                .containsExactly("Ada|ada@example.com|Love the site!");
    }

    /** What anybody can send without an account is limited per address, and only there. */
    @Test
    void oneAddressCannotFloodTheSite() throws Exception {
        String message = "{\"name\": \"Ada\", \"email\": \"ada@example.com\", \"message\": \"Love the site!\"}";
        flood("/api/contact", message, 5);
        flood("/api/games/elden-ring/reviews", VALID_REVIEW, 10);
        assertThat(count("contact_messages")).isEqualTo(5);
        assertThat(count("reviews")).isEqualTo(10);
        mvc.perform(from("203.0.113.8", "/api/contact", message)).andExpect(status().isCreated());
    }

    private void flood(String path, String body, int allowed) throws Exception {
        for (int i = 0; i < allowed; i++) {
            mvc.perform(from("203.0.113.7", path, body)).andExpect(status().isCreated());
        }
        mvc.perform(from("203.0.113.7", path, body)).andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.message").value("That was a lot of tries. Wait a few minutes and try again."));
    }

    private static MockHttpServletRequestBuilder from(String address, String path, String body) {
        return post(path).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(body).with(request -> {
            request.setRemoteAddr(address);
            return request;
        });
    }

    @Test
    void refusesInvalidContactMessages() throws Exception {
        expectContactError("{\"name\": \"\", \"email\": \"ada@example.com\", \"message\": \"Hello there\"}",
                "Enter your name (1–100 characters).");
        expectContactError("{\"name\": \"Ada\", \"email\": \"not-an-email\", \"message\": \"Hello there\"}",
                "Enter a valid email address.");
        expectContactError("{\"name\": \"Ada\", \"email\": \"ada@example\", \"message\": \"Hello there\"}",
                "Enter a valid email address.");
        expectContactError("{\"name\": \"Ada\", \"email\": \"ada@example.com\", \"message\": \"Hi\"}",
                "Write a message of at least 5 characters (max 4000).");
        assertThat(count("contact_messages")).isZero();
    }

    @Test
    void contactMessagesCannotBeReadBack() throws Exception {
        mvc.perform(get("/api/contact")).andExpect(status().isMethodNotAllowed());
    }

    private void saveReview(String author, String createdAt, boolean published) {
        db.sql("INSERT INTO reviews (game_slug, author_name, rating, vibe, body, created_at, is_published) VALUES ('elden-ring', ?, 4, '🥱 Mid', ?, ?, ?)")
                .params(author, "A review body that is long enough.", LocalDateTime.parse(createdAt), published).update();
    }

    private void expectReviewError(String body, String message) throws Exception {
        mvc.perform(post("/api/games/elden-ring/reviews").with(csrf()).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(message));
    }

    private void expectContactError(String body, String message) throws Exception {
        mvc.perform(post("/api/contact").with(csrf()).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(message));
    }
}
