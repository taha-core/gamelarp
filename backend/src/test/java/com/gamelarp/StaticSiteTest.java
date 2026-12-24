package com.gamelarp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.forwardedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.gamelarp.catalog.GameCatalog;
import com.gamelarp.web.PlainPages;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.io.FileSystemResource;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/** The React app, its deep links and the game images (test copy of index.html: src/test/resources/static). */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class StaticSiteTest {

    @Autowired MockMvc mvc;
    @Autowired GameCatalog games;

    @Test
    void pageAddressesServeTheReactApp() throws Exception {
        for (String page : new String[] {"/index.html", "/library", "/games/elden-ring", "/genres/rpg", "/contact", "/login", "/my-library"}) {
            mvc.perform(get(page))
                    .andExpect(status().isOk())
                    .andExpect(content().string(containsString("GameLarp test shell")));
        }
    }

    /** What a visitor needs first may come from Vercel's copy, the rest of the API never. */
    @Test
    void theFirstScreenDoesNotHaveToWaitForAServerThatWasAsleep() throws Exception {
        for (String address : new String[] {"/index.html", "/library", "/games/hades", "/api/catalog", "/api/features"}) {
            mvc.perform(get(address))
                    .andExpect(header().stringValues("Cache-Control", "max-age=0, must-revalidate"))
                    .andExpect(header().string("Vercel-CDN-Cache-Control", containsString("stale-while-revalidate=")))
                    .andExpect(header().doesNotExist("Set-Cookie"));
        }
        for (String address : new String[] {"/api/auth/me", "/api/games/hades/reviews", "/images/elden-ring/cover.jpg"}) {
            mvc.perform(get(address)).andExpect(header().doesNotExist("Vercel-CDN-Cache-Control"));
        }
        mvc.perform(get("/api/auth/me")).andExpect(header().string("Cache-Control", containsString("no-store")));
    }

    @Test
    void linksToGamesGenresAndComparisonsHaveTheirOwnCard() throws Exception {
        PlainPages pages = new PlainPages(games, "https://site.example", new FileSystemResource("../index.html"));
        assertThat(pages.game("hades").getBody())
                .contains("<title>Hades — GameLarp</title>", "<link rel=\"canonical\" href=\"https://site.example/games/hades\" />")
                .containsPattern("name=\"description\"\\s+content=\"Pain level 3 of 5 · ~25h · Action, Indie, RPG\\. A roguelike where")
                .containsPattern("og:title\"\\s+content=\"Hades — GameLarp\"")
                .containsPattern("og:description\"\\s+content=\"Pain level 3 of 5")
                .contains("og:image\" content=\"https://site.example/images/hades/hero.jpg\"")
                .doesNotContain("og:image:", "share.jpg", "Find Your Next Larp");
        assertThat(pages.game("ratchet-and-clank-rift-apart").getBody()).contains("<title>Ratchet &amp; Clank: Rift Apart — GameLarp</title>");
        assertThat(pages.game("no-such-game").getStatusCode().value()).isEqualTo(404);
        assertThat(pages.genre("rpg").getBody()).contains("<title>RPG Games — GameLarp</title>", "RPG games on GameLarp.\"", "share.jpg");
        assertThat(pages.genre("no-such-genre").getStatusCode().value()).isEqualTo(404);
        assertThat(pages.compare("elden-ring,no-such-game,sekiro"))
                .contains("<title>Elden Ring vs Sekiro", "Elden Ring: pain level ");
        assertThat(pages.compare("\"><script>")).contains("Find Your Next Larp").doesNotContain("<script>\"");
        assertThat(pages.sitemap()).contains("<loc>https://site.example/games/hades</loc>", "<loc>https://site.example/genres/rpg</loc>");
        assertThat(pages.robots()).contains("Sitemap: https://site.example/sitemap.xml");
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

    /** The build leaves a packed copy next to every script (vite.config.ts). */
    @Test
    void scriptsGoOutPackedToBrowsersThatCanUnpackThem() throws Exception {
        String script = "/assets/test-1234.js";
        mvc.perform(get(script).header("Accept-Encoding", "gzip, deflate, br, zstd"))
                .andExpect(header().string("Content-Encoding", "br"))
                .andExpect(header().string("Cache-Control", containsString("immutable")))
                .andExpect(content().contentTypeCompatibleWith("text/javascript"))
                .andExpect(content().string("the packed copy"))
                .andExpect(result -> assertThat(result.getResponse().getHeaderValues("Vary")).contains("Accept-Encoding"));
        mvc.perform(get(script).header("Accept-Encoding", "gzip"))
                .andExpect(header().doesNotExist("Content-Encoding"))
                .andExpect(content().string("// whole\n"));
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
