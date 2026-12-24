package com.gamelarp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/**
 * The CSRF flow exactly as the browser runs it: read the XSRF-TOKEN cookie, send it back in the
 * X-XSRF-TOKEN header.
 *
 * <p>Spring Security's test helper {@code .with(csrf())}, used by the other tests, permanently
 * swaps the token store of the application it runs in for one that writes no cookie. This class
 * never uses it, and the property below gives it an application context of its own.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "gamelarp.test.context=real-csrf")
class RealCsrfFlowTest {

    private static final String REGISTER = """
            {"username":"csrf_player","email":"csrf@example.com","password":"Larping4Life","confirmPassword":"Larping4Life"}
            """;

    @Autowired MockMvc mvc;
    @Autowired JdbcClient db;

    @BeforeEach
    void clean() {
        db.sql("DELETE FROM users").update();
    }

    private int players() {
        return db.sql("SELECT COUNT(*) FROM users").query(Integer.class).single();
    }

    @Test
    void theSessionEndpointHandsOutAReadableCsrfCookie() throws Exception {
        mvc.perform(get("/api/auth/me"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.authenticated").value(false))
                .andExpect(cookie().exists("XSRF-TOKEN"))
                .andExpect(cookie().httpOnly("XSRF-TOKEN", false))
                .andExpect(cookie().path("XSRF-TOKEN", "/"));
    }

    @Test
    void pagesScriptsAndImagesSetNoCookie() throws Exception {
        // Long-cached files must not carry Set-Cookie (see SpaCsrfTokenRequestHandler).
        for (String path : new String[] {"/", "/index.html", "/login", "/images/hades/cover.jpg"}) {
            mvc.perform(get(path)).andExpect(header().doesNotExist("Set-Cookie"));
        }
    }

    @Test
    void echoingTheCookieInTheHeaderIsAccepted() throws Exception {
        Cookie token = csrfCookie();
        mvc.perform(post("/api/auth/register").cookie(token).header("X-XSRF-TOKEN", token.getValue())
                        .contentType(MediaType.APPLICATION_JSON).content(REGISTER))
                .andExpect(status().isCreated());
        assertThat(players()).isEqualTo(1);
    }

    @Test
    void aWrongOrMissingHeaderIsRefused() throws Exception {
        Cookie token = csrfCookie();
        mvc.perform(post("/api/auth/register").cookie(token).header("X-XSRF-TOKEN", "forged-token")
                        .contentType(MediaType.APPLICATION_JSON).content(REGISTER))
                .andExpect(status().isForbidden());
        // A cross-site form can make the browser send the cookie, but not the header.
        mvc.perform(post("/api/auth/register").cookie(token)
                        .contentType(MediaType.APPLICATION_JSON).content(REGISTER))
                .andExpect(status().isForbidden());
        assertThat(players()).isZero();
    }

    @Test
    void loggingInIssuesAFreshToken() throws Exception {
        Cookie token = csrfCookie();
        mvc.perform(post("/api/auth/register").cookie(token).header("X-XSRF-TOKEN", token.getValue())
                        .contentType(MediaType.APPLICATION_JSON).content(REGISTER))
                .andExpect(status().isCreated());

        var login = mvc.perform(post("/api/auth/login").cookie(token).header("X-XSRF-TOKEN", token.getValue())
                        .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                        .param("email", "csrf@example.com").param("password", "Larping4Life"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("csrf_player"))
                .andReturn();

        // The response clears the old token and sets a new one in the same response.
        Cookie[] cookies = login.getResponse().getCookies();
        String fresh = null;
        for (Cookie c : cookies) {
            if (c.getName().equals("XSRF-TOKEN") && c.getMaxAge() != 0 && !c.getValue().isEmpty()) {
                fresh = c.getValue();
            }
        }
        assertThat(fresh).isNotNull().isNotEqualTo(token.getValue());
    }

    private Cookie csrfCookie() throws Exception {
        Cookie cookie = mvc.perform(get("/api/auth/me")).andReturn().getResponse().getCookie("XSRF-TOKEN");
        assertThat(cookie).isNotNull();
        return cookie;
    }
}
