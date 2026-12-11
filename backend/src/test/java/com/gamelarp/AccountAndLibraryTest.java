package com.gamelarp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestBuilders.formLogin;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.gamelarp.account.UserRepository;
import com.gamelarp.library.LibraryRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AccountAndLibraryTest {

    private static final String PASSWORD = "Larping4Life";

    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired LibraryRepository library;

    @BeforeEach
    void clean() {
        library.deleteAll();
        users.deleteAll();
    }

    // ------------------------------------------------------------------ registration

    @Test
    void registersAPlayerWithAHashedPassword() throws Exception {
        register("firelink_andy", "  Andy@Example.com ", PASSWORD, PASSWORD)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.username").value("firelink_andy"))
                .andExpect(jsonPath("$.email").value("andy@example.com"))
                .andExpect(jsonPath("$.passwordHash").doesNotExist())
                .andExpect(jsonPath("$.password").doesNotExist());

        assertThat(users.findByEmail("andy@example.com")).hasValueSatisfying(user -> {
            assertThat(user.getPasswordHash()).startsWith("{bcrypt}").doesNotContain(PASSWORD);
        });
    }

    @Test
    void refusesInvalidRegistrations() throws Exception {
        expectError(register("ab", "a@example.com", PASSWORD, PASSWORD), 400,
                "Username must be 3 to 20 letters, numbers or underscores.");
        expectError(register("has space", "a@example.com", PASSWORD, PASSWORD), 400,
                "Username must be 3 to 20 letters, numbers or underscores.");
        expectError(register("player_one", "not-an-email", PASSWORD, PASSWORD), 400, "Enter a valid email address.");
        expectError(register("player_one", "a@example.com", "short1A", "short1A"), 400,
                "Password must be 8 to 72 characters and include an uppercase letter, a lowercase letter and a number.");
        expectError(register("player_one", "a@example.com", "alllowercase1", "alllowercase1"), 400,
                "Password must be 8 to 72 characters and include an uppercase letter, a lowercase letter and a number.");
        expectError(register("player_one", "a@example.com", "😀".repeat(19) + "aA1", "😀".repeat(19) + "aA1"), 400,
                "Password must be 8 to 72 characters and include an uppercase letter, a lowercase letter and a number.");
        expectError(register("player_one", "a@example.com", PASSWORD, PASSWORD + "x"), 400, "Passwords do not match.");
        assertThat(users.count()).isZero();
    }

    @Test
    void usernamesAndEmailsAreUniqueIgnoringCase() throws Exception {
        register("player_one", "one@example.com", PASSWORD, PASSWORD).andExpect(status().isCreated());
        expectError(register("PLAYER_ONE", "other@example.com", PASSWORD, PASSWORD), 409, "That username is already taken.");
        expectError(register("player_two", "ONE@example.com", PASSWORD, PASSWORD), 409,
                "An account with that email already exists.");
        assertThat(users.count()).isEqualTo(1);
    }

    @Test
    void changesWithoutTheCsrfTokenAreRefused() throws Exception {
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content(registerJson("player_one", "one@example.com", PASSWORD, PASSWORD)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message").value("Your session expired. Refresh the page and try again."));
        assertThat(users.count()).isZero();
    }

    // ------------------------------------------------------------------ login / logout

    @Test
    void logsInWithEmailAndPasswordAndOut() throws Exception {
        register("player_one", "one@example.com", PASSWORD, PASSWORD).andExpect(status().isCreated());

        mvc.perform(formLogin("/api/auth/login").userParameter("email").user("one@example.com").password("Wrong4Password"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("Incorrect email or password."));
        mvc.perform(formLogin("/api/auth/login").userParameter("email").user("nobody@example.com").password(PASSWORD))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("Incorrect email or password."));

        MockHttpSession session = login(" ONE@example.com ");
        mvc.perform(get("/api/auth/me").session(session))
                .andExpect(jsonPath("$.authenticated").value(true))
                .andExpect(jsonPath("$.user.username").value("player_one"));

        mvc.perform(post("/api/auth/logout").session(session).with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Logged out."));
        mvc.perform(get("/api/auth/me").session(session)).andExpect(jsonPath("$.authenticated").value(false));
        mvc.perform(get("/api/library").session(session)).andExpect(status().isUnauthorized());
    }

    @Test
    void loginAnswersWithTheUser() throws Exception {
        register("player_one", "one@example.com", PASSWORD, PASSWORD).andExpect(status().isCreated());
        mvc.perform(formLogin("/api/auth/login").userParameter("email").user("one@example.com").password(PASSWORD))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("player_one"))
                .andExpect(jsonPath("$.passwordHash").doesNotExist());
    }

    // ------------------------------------------------------------------ library

    @Test
    void theLibraryNeedsALogin() throws Exception {
        mvc.perform(get("/api/library"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("Please log in to continue."));
        mvc.perform(post("/api/library").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"gameSlug\":\"hades\",\"status\":\"COMPLETED\"}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void addsUpdatesAndRemovesGames() throws Exception {
        MockHttpSession me = registerAndLogin("player_one", "one@example.com");

        addToLibrary(me, "{\"gameSlug\":\"hades\",\"status\":\"CURRENTLY_PLAYING\",\"hoursPlayed\":12,\"notes\":\"  Escaped once!  \"}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.gameSlug").value("hades"))
                .andExpect(jsonPath("$.status").value("CURRENTLY_PLAYING"))
                .andExpect(jsonPath("$.hoursPlayed").value(12))
                .andExpect(jsonPath("$.notes").value("Escaped once!"))
                .andExpect(jsonPath("$.addedAt").isString());
        addToLibrary(me, "{\"gameSlug\":\"balatro\",\"status\":\"PLAN_TO_PLAY\"}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.hoursPlayed").value(0))
                .andExpect(jsonPath("$.notes").value(nullValue()));

        mvc.perform(get("/api/library").session(me))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].gameSlug").value("balatro"))
                .andExpect(jsonPath("$[1].gameSlug").value("hades"));

        mvc.perform(patch("/api/library/hades").session(me).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"COMPLETED\",\"hoursPlayed\":40}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.hoursPlayed").value(40))
                .andExpect(jsonPath("$.notes").value("Escaped once!"));
        mvc.perform(patch("/api/library/hades").session(me).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"notes\":\"   \"}"))
                .andExpect(jsonPath("$.notes").value(nullValue()))
                .andExpect(jsonPath("$.status").value("COMPLETED"));

        mvc.perform(delete("/api/library/hades").session(me).with(csrf())).andExpect(status().isNoContent());
        mvc.perform(delete("/api/library/hades").session(me).with(csrf()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("That game is not in your library."));
        mvc.perform(get("/api/library").session(me)).andExpect(jsonPath("$", hasSize(1)));
    }

    @Test
    void refusesBadLibraryChanges() throws Exception {
        MockHttpSession me = registerAndLogin("player_one", "one@example.com");
        addToLibrary(me, "{\"gameSlug\":\"hades\",\"status\":\"COMPLETED\"}").andExpect(status().isCreated());

        expectError(addToLibrary(me, "{\"gameSlug\":\"hades\",\"status\":\"DROPPED\"}"), 409,
                "That game is already in your library.");
        expectError(addToLibrary(me, "{\"gameSlug\":\"not-a-game\",\"status\":\"DROPPED\"}"), 404,
                "There is no game called \"not-a-game\".");
        expectError(addToLibrary(me, "{\"gameSlug\":\"balatro\",\"status\":\"BEATEN_IT\"}"), 400,
                "Pick one of the listed options.");
        expectError(addToLibrary(me, "{\"gameSlug\":\"balatro\"}"), 400, "Pick a status.");
        expectError(addToLibrary(me, "{\"gameSlug\":\"balatro\",\"status\":\"DROPPED\",\"hoursPlayed\":10000}"), 400,
                "Hours played must be a whole number between 0 and 9999.");
        expectError(addToLibrary(me, "{\"gameSlug\":\"balatro\",\"status\":\"DROPPED\",\"notes\":\"" + "x".repeat(2001) + "\"}"),
                400, "Notes can be up to 2000 characters.");
        mvc.perform(get("/api/library").session(me)).andExpect(jsonPath("$", hasSize(1)));
    }

    @Test
    void playersOnlySeeAndChangeTheirOwnLibrary() throws Exception {
        MockHttpSession alice = registerAndLogin("alice", "alice@example.com");
        MockHttpSession bob = registerAndLogin("bob_the_builder", "bob@example.com");
        addToLibrary(alice, "{\"gameSlug\":\"hades\",\"status\":\"COMPLETED\"}").andExpect(status().isCreated());

        mvc.perform(get("/api/library").session(bob)).andExpect(jsonPath("$", hasSize(0)));
        mvc.perform(patch("/api/library/hades").session(bob).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"DROPPED\"}"))
                .andExpect(status().isNotFound());
        mvc.perform(delete("/api/library/hades").session(bob).with(csrf())).andExpect(status().isNotFound());
        // Bob can track the same game in his own library.
        addToLibrary(bob, "{\"gameSlug\":\"hades\",\"status\":\"DROPPED\"}").andExpect(status().isCreated());

        mvc.perform(get("/api/library").session(alice))
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].status").value("COMPLETED"));
    }

    // ------------------------------------------------------------------ helpers

    private org.springframework.test.web.servlet.ResultActions register(
            String username, String email, String password, String confirm) throws Exception {
        return mvc.perform(post("/api/auth/register").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content(registerJson(username, email, password, confirm)));
    }

    private static String registerJson(String username, String email, String password, String confirm) {
        return String.format("{\"username\":\"%s\",\"email\":\"%s\",\"password\":\"%s\",\"confirmPassword\":\"%s\"}",
                username, email, password, confirm);
    }

    private MockHttpSession login(String email) throws Exception {
        var result = mvc.perform(formLogin("/api/auth/login").userParameter("email").user(email).password(PASSWORD))
                .andExpect(status().isOk())
                .andReturn();
        return (MockHttpSession) result.getRequest().getSession(false);
    }

    private MockHttpSession registerAndLogin(String username, String email) throws Exception {
        register(username, email, PASSWORD, PASSWORD).andExpect(status().isCreated());
        return login(email);
    }

    private org.springframework.test.web.servlet.ResultActions addToLibrary(MockHttpSession session, String json)
            throws Exception {
        return mvc.perform(post("/api/library").session(session).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private static void expectError(org.springframework.test.web.servlet.ResultActions result, int status, String message)
            throws Exception {
        result.andExpect(status().is(status)).andExpect(jsonPath("$.message").value(message));
    }
}
