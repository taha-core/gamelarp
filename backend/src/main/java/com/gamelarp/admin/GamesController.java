package com.gamelarp.admin;

import com.fasterxml.jackson.databind.JsonNode;
import com.gamelarp.account.AppUserDetails;
import com.gamelarp.admin.CatalogAdmin.Listed;
import com.gamelarp.admin.CatalogAdmin.Opened;
import com.gamelarp.feature.Feature;
import com.gamelarp.media.MediaStore;
import java.util.List;
import java.util.Map;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** The catalog, for administrators. */
@RestController
@Feature("admin")
@RequestMapping("/api/admin")
public class GamesController {
    /** revision: the one the editor was opened with, so two people can't overwrite each other. */
    public record Change(String slug, int revision, JsonNode game, String reason) {}

    private final CatalogAdmin catalog;
    private final MediaStore media;

    public GamesController(CatalogAdmin catalog, MediaStore media) {
        this.catalog = catalog;
        this.media = media;
    }

    @GetMapping("/games")
    public List<Listed> list() {
        return catalog.list();
    }

    @GetMapping("/games/{slug}")
    public Opened open(@PathVariable String slug) {
        return catalog.open(slug);
    }

    @PostMapping("/games")
    @ResponseStatus(HttpStatus.CREATED)
    public Opened create(@AuthenticationPrincipal AppUserDetails me, @RequestBody Change change) {
        return catalog.create(me.getId(), change.slug(), change.game());
    }

    @PutMapping("/games/{slug}")
    public Opened save(@AuthenticationPrincipal AppUserDetails me, @PathVariable String slug, @RequestBody Change change) {
        return catalog.saveDraft(me.getId(), slug, change.revision(), change.game());
    }

    @PostMapping("/games/{slug}/publish")
    public Opened publish(@AuthenticationPrincipal AppUserDetails me, @PathVariable String slug, @RequestBody Change change) {
        return catalog.publish(me.getId(), slug, change.revision());
    }

    @PostMapping("/games/{slug}/discard")
    public Opened discard(@AuthenticationPrincipal AppUserDetails me, @PathVariable String slug, @RequestBody Change change) {
        return catalog.discardDraft(me.getId(), slug, change.revision());
    }

    @PostMapping("/games/{slug}/archive")
    public Opened archive(@AuthenticationPrincipal AppUserDetails me, @PathVariable String slug, @RequestBody Change change) {
        return catalog.archive(me.getId(), slug, change.reason());
    }

    @PostMapping("/games/{slug}/restore")
    public Opened restore(@AuthenticationPrincipal AppUserDetails me, @PathVariable String slug) {
        return catalog.restore(me.getId(), slug);
    }

    @PostMapping("/games/{slug}/rename")
    public Opened rename(@AuthenticationPrincipal AppUserDetails me, @PathVariable String slug, @RequestBody Change change) {
        return catalog.rename(me.getId(), slug, change.slug());
    }

    @DeleteMapping("/games/{slug}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@AuthenticationPrincipal AppUserDetails me, @PathVariable String slug, @RequestParam String confirm) {
        catalog.delete(me.getId(), slug, confirm);
    }

    @PostMapping("/media")
    public Map<String, String> upload(@AuthenticationPrincipal AppUserDetails me, @RequestParam MultipartFile file) {
        return Map.of("url", "/media/" + media.save(me.getId(), MediaStore.Kind.SHOT, file).name());
    }

    @GetMapping("/catalog-export")
    public ResponseEntity<byte[]> export() {
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename("gamelarp-catalog.zip").build().toString())
                .header(HttpHeaders.CONTENT_TYPE, "application/zip").body(catalog.export(media.folder()));
    }
}
