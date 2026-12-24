package com.gamelarp;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.forwardedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/** The React app, its deep links and the game images (test copy of index.html: src/test/resources/static). */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class StaticSiteTest {

    @Autowired MockMvc mvc;

    @Test
    void pageAddressesServeTheReactApp() throws Exception {
        for (String page : new String[] {"/index.html", "/library", "/games/elden-ring", "/genres/rpg", "/contact", "/login", "/my-library"}) {
            mvc.perform(get(page))
                    .andExpect(status().isOk())
                    .andExpect(content().string(containsString("GameLarp test shell")))
                    .andExpect(header().string("Cache-Control", containsString("no-cache")));
        }
    }

    /** On Vercel every file has the same date after every build. */
    @Test
    void aNewVersionIsNeverTakenForTheOldOneByItsDate() throws Exception {
        String image = "/images/elden-ring/cover.jpg";
        for (String address : new String[] {"/index.html", "/library", image}) {
            mvc.perform(get(address).header("If-Modified-Since", "Fri, 01 Jan 2100 00:00:00 GMT"))
                    .andExpect(status().isOk())
                    .andExpect(header().doesNotExist("Last-Modified"));
        }
        String tag = mvc.perform(get(image)).andReturn().getResponse().getHeader("ETag");
        mvc.perform(get(image).header("If-None-Match", tag)).andExpect(status().isNotModified());
    }

    @Test
    void pagesCarrySecurityHeaders() throws Exception {
        mvc.perform(get("/library"))
                .andExpect(header().string("Content-Security-Policy", containsString("default-src 'self'")))
                .andExpect(header().string("Content-Security-Policy", containsString("img-src 'self' data: blob: https://shared.akamai.steamstatic.com;")))
                .andExpect(header().string("Content-Security-Policy", containsString("frame-ancestors 'none'")))
                .andExpect(header().string("X-Frame-Options", "DENY"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"));
    }

    @Test
    void homePageForwardsToTheReactApp() throws Exception {
        // Spring Boot's welcome page forwards / to index.html; MockMvc reports the forward
        // instead of following it.
        mvc.perform(get("/")).andExpect(status().isOk()).andExpect(forwardedUrl("index.html"));
    }

    @Test
    void gameImagesAreServedWithCaching() throws Exception {
        mvc.perform(get("/images/elden-ring/cover.jpg"))
                .andExpect(status().isOk())
                .andExpect(content().contentType("image/jpeg"))
                .andExpect(header().string("Cache-Control", containsString("max-age=604800")));
    }

    @Test
    void missingFilesAndApiAddressesAre404NotTheApp() throws Exception {
        mvc.perform(get("/images/elden-ring/missing.jpg")).andExpect(status().isNotFound());
        mvc.perform(get("/images/no-such-folder")).andExpect(status().isNotFound());
        mvc.perform(get("/assets/missing-1234.js")).andExpect(status().isNotFound());
        mvc.perform(get("/robots-missing.txt")).andExpect(status().isNotFound());
        mvc.perform(get("/api/unknown")).andExpect(status().isNotFound());
        mvc.perform(get("/api")).andExpect(status().isNotFound());
    }

    @Test
    void pathTraversalIsRefused() throws Exception {
        // Spring Security's firewall refuses "../" outright (400) before any file lookup.
        mvc.perform(get("/images/../application.properties")).andExpect(status().is4xxClientError());
        mvc.perform(get("/%2e%2e/application.properties")).andExpect(status().is4xxClientError());
    }
}
