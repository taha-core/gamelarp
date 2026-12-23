package com.gamelarp.connect;

import com.fasterxml.jackson.databind.JsonNode;
import com.gamelarp.account.AppUserDetails;
import com.gamelarp.feature.Feature;
import com.gamelarp.media.MediaStore;
import com.gamelarp.web.Remote;
import com.gamelarp.web.Remote.Kind;
import com.gamelarp.web.Remote.Trouble;
import java.net.URI;
import java.net.http.HttpRequest;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.StreamSupport;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * Details of games from IGDB, for the game editor. It only shows what IGDB says; the administrator
 * picks what goes into the form, and nothing changes until they save. https://api-docs.igdb.com
 */
@RestController
@Feature("connections")
@RequestMapping("/api/admin/metadata")
public class Igdb {
    public record Status(boolean configured) {}

    public record Hit(long id, String title, Integer year, String cover) {}

    public record Video(String name, String url) {}

    /** Pictures are IGDB's ids. modes uses the site's own words. */
    public record Details(long id, String url, String title, String description, String released, String developer, String publisher,
                          String platforms, List<String> modes, String app, List<String> addons, String cover, List<String> screenshots,
                          List<Video> videos) {}

    public record Uploaded(String url) {}

    private static final Pattern STEAM_APP = Pattern.compile("store\\.steampowered\\.com/app/(\\d+)");
    private static final Map<String, String> MODES = Map.of("Single player", "solo", "Co-operative", "coop", "Split screen", "couch", "Multiplayer", "versus");

    private final Remote remote;
    private final MediaStore media;
    private final String id;
    private final String secret;
    private final String loginUrl;
    private final String api;
    private final String images;
    private String token;
    private Instant tokenEnds = Instant.MIN;
    private long lastCall;

    public Igdb(Remote remote, MediaStore media, @Value("${gamelarp.igdb.client-id}") String id, @Value("${gamelarp.igdb.client-secret}") String secret,
                @Value("${gamelarp.igdb.login-url}") String loginUrl, @Value("${gamelarp.igdb.api-url}") String api,
                @Value("${gamelarp.igdb.image-url}") String images) {
        this.remote = remote;
        this.media = media;
        this.id = id;
        this.secret = secret;
        this.loginUrl = loginUrl;
        this.api = api;
        this.images = images;
    }

    @GetMapping
    public Status status() {
        return new Status(!id.isBlank() && !secret.isBlank());
    }

    @GetMapping("/search")
    public List<Hit> search(@RequestParam String q) {
        String text = q.strip().replaceAll("[\"\\\\;\\p{Cntrl}]", " ");
        if (text.length() < 2 || text.length() > 100) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Search for 2 to 100 characters.");
        }
        List<Hit> hits = new ArrayList<>();
        for (JsonNode game : games("search \"" + text + "\"; fields name,first_release_date,cover.image_id; limit 20;")) {
            LocalDate day = day(game);
            hits.add(new Hit(game.path("id").asLong(), game.path("name").asText(), day == null ? null : day.getYear(), game.at("/cover/image_id").asText(null)));
        }
        return hits;
    }

    @GetMapping("/{game}")
    public Details details(@PathVariable long game) {
        JsonNode found = games("fields name,url,summary,first_release_date,cover.image_id,screenshots.image_id,artworks.image_id,platforms.name,game_modes.name,"
                + "involved_companies.developer,involved_companies.publisher,involved_companies.company.name,external_games.url,"
                + "dlcs.name,expansions.name,videos.name,videos.video_id; where id = " + game + ";").path(0);
        if (found.isMissingNode()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "IGDB doesn't have that game.");
        }
        String app = null;
        for (JsonNode other : found.path("external_games")) {
            Matcher steam = STEAM_APP.matcher(other.path("url").asText());
            app = app == null && steam.find() ? steam.group(1) : app;
        }
        LocalDate day = day(found);
        List<Video> videos = new ArrayList<>();
        found.path("videos").forEach(video -> videos.add(new Video(video.path("name").asText(), "https://www.youtube.com/watch?v=" + video.path("video_id").asText())));
        Set<String> addons = new LinkedHashSet<>(names(found.path("expansions")));
        addons.addAll(names(found.path("dlcs")));
        List<String> pictures = new ArrayList<>(ids(found.path("screenshots")));
        pictures.addAll(ids(found.path("artworks")));
        return new Details(game, found.path("url").asText(null), found.path("name").asText(), found.path("summary").asText(null),
                day == null ? null : day.toString(), company(found, "developer"), company(found, "publisher"),
                String.join(", ", names(found.path("platforms"))), names(found.path("game_modes")).stream().map(MODES::get).filter(mode -> mode != null).toList(),
                app, List.copyOf(addons), found.at("/cover/image_id").asText(null), pictures, videos);
    }

    /** The site's security policy only allows its own pictures, so previews come through here. */
    @GetMapping("/picture/{image:[a-z0-9_]{1,60}}")
    public ResponseEntity<byte[]> picture(@PathVariable String image) {
        return ResponseEntity.ok().contentType(MediaType.IMAGE_JPEG).cacheControl(CacheControl.maxAge(Duration.ofHours(1)).cachePrivate())
                .body(download("t_screenshot_med", image));
    }

    /** Copies a picture to this site, so the page doesn't depend on IGDB. */
    @PostMapping("/picture/{image:[a-z0-9_]{1,60}}")
    public Uploaded take(@PathVariable String image, @RequestParam MediaStore.Kind kind, @AuthenticationPrincipal AppUserDetails me) {
        if (kind != MediaStore.Kind.COVER && kind != MediaStore.Kind.SHOT) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "That isn't a picture of a game.");
        }
        return new Uploaded("/media/" + media.save(me.getId(), kind, download(kind == MediaStore.Kind.COVER ? "t_cover_big_2x" : "t_1080p", image)).name());
    }

    private byte[] download(String size, String image) {
        try {
            return remote.bytes(Remote.get(images + "/" + size + "/" + image + ".jpg", Map.of()));
        } catch (Trouble e) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "IGDB didn't give the picture. " + e.getMessage());
        }
    }

    /** One call at a time and at most four a second: that is IGDB's limit. */
    private synchronized JsonNode games(String query) {
        if (!status().configured()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This server isn't set up for IGDB yet.");
        }
        try {
            try {
                return ask(query);
            } catch (Trouble e) {
                if (e.kind() != Kind.DENIED) {
                    throw e;
                }
                // The key can end early. A new one, once.
                tokenEnds = Instant.MIN;
                return ask(query);
            }
        } catch (Trouble e) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "IGDB couldn't be read. " + e.getMessage());
        }
    }

    private JsonNode ask(String query) {
        if (tokenEnds.isBefore(Instant.now())) {
            JsonNode answer = remote.json(Remote.post(loginUrl, Map.of("client_id", id, "client_secret", secret, "grant_type", "client_credentials")));
            token = answer.path("access_token").asText();
            tokenEnds = Instant.now().plusSeconds(Math.max(0, answer.path("expires_in").asLong() - 300));
        }
        try {
            Thread.sleep(Math.clamp(lastCall + 260 - System.currentTimeMillis(), 0, 260));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        lastCall = System.currentTimeMillis();
        return remote.json(HttpRequest.newBuilder(URI.create(api + "/games")).header("Client-ID", id).header("Authorization", "Bearer " + token)
                .POST(HttpRequest.BodyPublishers.ofString(query)));
    }

    private static LocalDate day(JsonNode game) {
        return game.hasNonNull("first_release_date") ? LocalDate.ofInstant(Instant.ofEpochSecond(game.path("first_release_date").asLong()), ZoneOffset.UTC) : null;
    }

    private static String company(JsonNode game, String role) {
        List<String> found = StreamSupport.stream(game.path("involved_companies").spliterator(), false).filter(one -> one.path(role).asBoolean())
                .map(one -> one.at("/company/name").asText()).toList();
        return found.isEmpty() ? null : String.join(", ", found);
    }

    private static List<String> names(JsonNode list) {
        return StreamSupport.stream(list.spliterator(), false).map(one -> one.path("name").asText()).filter(name -> !name.isEmpty()).toList();
    }

    private static List<String> ids(JsonNode list) {
        return StreamSupport.stream(list.spliterator(), false).map(one -> one.path("image_id").asText()).filter(name -> !name.isEmpty()).toList();
    }
}
