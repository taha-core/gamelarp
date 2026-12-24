package com.gamelarp.web;

import com.fasterxml.jackson.databind.JsonNode;
import com.gamelarp.catalog.GameCatalog;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.regex.Matcher;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.util.HtmlUtils;

/**
 * For those who read a page without running it: Discord, which shows a card for a link, Google and
 * others. The site is one index.html for every address (WebConfig); for a game, a genre and a
 * comparison its title, description and picture are filled in here.
 */
@RestController
public class PlainPages {
    private static final String HTML = "text/html;charset=UTF-8";
    /** Pages worth finding with a search, besides those of genres and games. */
    private static final List<String> PAGES = List.of("/", "/library", "/categories", "/compare", "/next", "/community", "/about", "/contact");

    private final GameCatalog catalog;
    private final String site;
    private final String index;

    public PlainPages(GameCatalog catalog, @Value("${gamelarp.site-url}") String site,
                      @Value("classpath:/static/index.html") Resource index) throws IOException {
        this.catalog = catalog;
        this.site = site;
        // Missing while the site is being developed: Vite serves the pages then.
        this.index = index.exists() ? index.getContentAsString(StandardCharsets.UTF_8) : "";
    }

    @GetMapping(value = "/games/{slug}", produces = HTML)
    public ResponseEntity<String> game(@PathVariable String slug) {
        // By an address it used to have, too. The site then moves on to the new one.
        JsonNode game = catalog.get(catalog.canonical(slug));
        if (game == null) {
            return lost();
        }
        String genres = catalog.genres(game.path("slug").asText()).stream().map(this::genreName).collect(Collectors.joining(", "));
        return ResponseEntity.ok(card("/games/" + game.path("slug").asText(), game.path("title").asText(),
                StringUtils.capitalize(sayPain(game)) + " · " + genres + ". " + game.path("description").asText(), game.path("heroUrl").asText()));
    }

    @GetMapping(value = "/genres/{slug}", produces = HTML)
    public ResponseEntity<String> genre(@PathVariable String slug) {
        for (JsonNode genre : catalog.bundled().path("genres")) {
            if (genre.path("slug").asText().equals(slug)) {
                String name = genre.path("name").asText();
                long games = catalog.published().stream().filter(game -> catalog.genres(game.path("slug").asText()).contains(slug)).count();
                return ResponseEntity.ok(card("/genres/" + slug, name + " Games",
                        "%s. Browse all %d %s games on GameLarp.".formatted(genre.path("lead").asText(), games, name), null));
            }
        }
        return lost();
    }

    @GetMapping(value = "/compare", produces = HTML)
    public String compare(@RequestParam(defaultValue = "") String games) {
        List<JsonNode> found = new ArrayList<>();
        Arrays.stream(games.split(",")).map(catalog::canonical).distinct().filter(catalog::isPublished).limit(4)
                .forEach(slug -> found.add(catalog.get(slug)));
        return found.size() < 2 ? index : card("/compare",
                found.stream().map(game -> game.path("title").asText()).collect(Collectors.joining(" vs ")),
                found.stream().map(game -> game.path("title").asText() + ": " + sayPain(game)).collect(Collectors.joining(". ")),
                found.getFirst().path("heroUrl").asText());
    }

    @GetMapping(value = "/sitemap.xml", produces = MediaType.APPLICATION_XML_VALUE)
    public String sitemap() {
        List<String> pages = new ArrayList<>(PAGES);
        catalog.bundled().path("genres").forEach(genre -> pages.add("/genres/" + genre.path("slug").asText()));
        catalog.published().forEach(game -> pages.add("/games/" + game.path("slug").asText()));
        return pages.stream().map(page -> "<url><loc>" + site + page + "</loc></url>\n").collect(Collectors.joining("", """
                <?xml version="1.0" encoding="UTF-8"?>
                <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
                """, "</urlset>\n"));
    }

    @GetMapping(value = "/robots.txt", produces = MediaType.TEXT_PLAIN_VALUE)
    public String robots() {
        return "User-agent: *\nAllow: /\n\nSitemap: " + site + "/sitemap.xml\n";
    }

    /** The site itself says "not found"; the status is for everybody else. */
    private ResponseEntity<String> lost() {
        return ResponseEntity.status(404).body(index);
    }

    private static String sayPain(JsonNode game) {
        return "pain level %d of 5 · %s".formatted(game.path("pain").asInt(), game.path("timeSink").asText());
    }

    private String genreName(String slug) {
        for (JsonNode genre : catalog.bundled().path("genres")) {
            if (genre.path("slug").asText().equals(slug)) {
                return genre.path("name").asText();
            }
        }
        return slug;
    }

    private String card(String address, String title, String text, String picture) {
        String page = index.replaceFirst("<title>[^<]*", Matcher.quoteReplacement("<title>" + escape(title + " — GameLarp")))
                .replace("</head>", "  <link rel=\"canonical\" href=\"" + escape(site + address) + "\" />\n  </head>");
        page = fill(fill(fill(page, "og:title", title + " — GameLarp"), "og:description", text), "description", text);
        // The size and the text of the usual picture don't fit another one.
        return picture == null || picture.isEmpty() ? page
                : fill(page, "og:image", picture.startsWith("/") ? site + picture : picture).replaceAll("\\s*<meta property=\"og:image:[^>]*>", "");
    }

    /** Sets the content of one meta tag. */
    private static String fill(String page, String name, String content) {
        return page.replaceFirst("(\"" + name + "\"\\s+content=\")[^\"]*", "$1" + Matcher.quoteReplacement(escape(content)));
    }

    private static String escape(String text) {
        return HtmlUtils.htmlEscape(text, "UTF-8");
    }
}
