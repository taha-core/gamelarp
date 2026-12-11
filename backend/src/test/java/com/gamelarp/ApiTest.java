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
import com.gamelarp.contact.ContactMessageRepository;
import com.gamelarp.review.Review;
import com.gamelarp.review.ReviewRepository;
import com.gamelarp.review.ReviewRequest;
import java.time.Instant;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ApiTest {

    private static final String VALID_REVIEW = """
            {"rating": 5, "vibe": "🔥 Peak", "authorName": "  Tarnished  ", "hoursPlayed": 120,
             "body": "Hard, fair and endlessly rewarding to explore.", "containsSpoilers": false}
            """;

    @Autowired MockMvc mvc;
    @Autowired ReviewRepository reviews;
    @Autowired ContactMessageRepository contactMessages;
    @Autowired GameCatalog catalog;

    @BeforeEach
    void clean() {
        reviews.deleteAll();
        contactMessages.deleteAll();
    }

    @Test
    void readsTheSixtyGamesFromTheSharedCatalog() {
        assertThat(catalog.size()).isEqualTo(60);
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
        saveReview("Older review", Instant.parse("2026-01-01T00:00:00Z"), true);
        saveReview("Newer review", Instant.parse("2026-06-01T00:00:00Z"), true);
        saveReview("Hidden review", Instant.parse("2026-07-01T00:00:00Z"), false);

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
        assertThat(reviews.count()).isZero();
    }

    @Test
    void unknownGamesAre404() throws Exception {
        mvc.perform(get("/api/games/not-a-game/reviews"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("There is no game called \"not-a-game\"."));
        mvc.perform(post("/api/games/not-a-game/reviews").with(csrf()).contentType(MediaType.APPLICATION_JSON).content(VALID_REVIEW))
                .andExpect(status().isNotFound());
        assertThat(reviews.count()).isZero();
    }

    @Test
    void savesContactMessages() throws Exception {
        mvc.perform(post("/api/contact").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\": \" Ada \", \"email\": \"ada@example.com\", \"message\": \"Love the site!\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.message").isString());
        assertThat(contactMessages.findAll()).singleElement().satisfies(m -> {
            assertThat(m.getName()).isEqualTo("Ada");
            assertThat(m.getEmail()).isEqualTo("ada@example.com");
            assertThat(m.getCreatedAt()).isNotNull();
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
        assertThat(contactMessages.count()).isZero();
    }

    @Test
    void contactMessagesCannotBeReadBack() throws Exception {
        mvc.perform(get("/api/contact")).andExpect(status().isMethodNotAllowed());
    }

    private void saveReview(String author, Instant createdAt, boolean published) {
        Review review = new Review("elden-ring",
                new ReviewRequest(4, "🥱 Mid", author, null, "A review body that is long enough.", false));
        review.setCreatedAt(createdAt);
        review.setPublished(published);
        reviews.save(review);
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
