package com.gamelarp.library;

import com.gamelarp.account.AppUserDetails;
import com.gamelarp.feature.Feature;
import com.gamelarp.library.LibraryRequests.Update;
import com.gamelarp.library.ShelfService.Shelf;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * Favourites, wishlist, ownership, tags, collections, bulk changes, import and export for the
 * logged-in player. Changes answer with the whole shelf, so the site never has to guess.
 */
@RestController
@Feature("library")
@RequestMapping("/api/me")
public class ShelfController {
    private final ShelfService shelf;
    private final LibraryService library;
    private final LibraryFiles files;

    public ShelfController(ShelfService shelf, LibraryService library, LibraryFiles files) {
        this.shelf = shelf;
        this.library = library;
        this.files = files;
    }

    @GetMapping("/shelf")
    public Shelf shelf(@AuthenticationPrincipal AppUserDetails me) {
        return shelf.shelf(me.getId());
    }

    public record MarkRequest(Boolean favourite, Boolean wishlist,
                              @Pattern(regexp = "YES|NO|UNKNOWN", message = "Pick one of the listed options.") String owned) {}

    @PatchMapping("/marks/{slug}")
    public Shelf mark(@PathVariable String slug, @Valid @RequestBody MarkRequest request, @AuthenticationPrincipal AppUserDetails me) {
        shelf.mark(me.getId(), slug, request.favourite(), request.wishlist(), request.owned());
        return shelf(me);
    }

    // --- Tags ------------------------------------------------------------------------------------

    public record Name(String name) {}

    public record Merge(@NotNull Long into) {}

    @PostMapping("/tags")
    public Shelf createTag(@RequestBody Name request, @AuthenticationPrincipal AppUserDetails me) {
        shelf.tag(me.getId(), request.name());
        return shelf(me);
    }

    @PatchMapping("/tags/{id}")
    public Shelf renameTag(@PathVariable long id, @RequestBody Name request, @AuthenticationPrincipal AppUserDetails me) {
        shelf.renameTag(me.getId(), id, request.name());
        return shelf(me);
    }

    @PostMapping("/tags/{id}/merge")
    public Shelf mergeTags(@PathVariable long id, @Valid @RequestBody Merge request, @AuthenticationPrincipal AppUserDetails me) {
        shelf.mergeTags(me.getId(), id, request.into());
        return shelf(me);
    }

    @DeleteMapping("/tags/{id}")
    public Shelf deleteTag(@PathVariable long id, @AuthenticationPrincipal AppUserDetails me) {
        shelf.deleteTag(me.getId(), id);
        return shelf(me);
    }

    // --- Collections -----------------------------------------------------------------------------

    public record CollectionRequest(
            String name,
            @Size(max = 500, message = "A description can be up to 500 characters.") String description,
            @Size(max = 80) String coverSlug,
            @Pattern(regexp = "PRIVATE|FRIENDS|PUBLIC", message = "Pick who can see it.") String visibility) {}

    public record Slugs(@NotNull @Size(max = 2000) List<String> games) {}

    public record Share(boolean shared) {}

    @PostMapping("/collections")
    public Shelf createCollection(@Valid @RequestBody CollectionRequest request, @AuthenticationPrincipal AppUserDetails me) {
        shelf.createCollection(me.getId(), request.name(), request.description(), request.visibility());
        return shelf(me);
    }

    @PatchMapping("/collections/{id}")
    public Shelf updateCollection(@PathVariable long id, @Valid @RequestBody CollectionRequest request,
                                  @AuthenticationPrincipal AppUserDetails me) {
        shelf.updateCollection(me.getId(), id, request.name(), request.description(), request.coverSlug(), request.visibility());
        return shelf(me);
    }

    @DeleteMapping("/collections/{id}")
    public Shelf deleteCollection(@PathVariable long id, @AuthenticationPrincipal AppUserDetails me) {
        shelf.deleteCollection(me.getId(), id);
        return shelf(me);
    }

    @PutMapping("/collections/{id}/order")
    public Shelf order(@PathVariable long id, @Valid @RequestBody Slugs request, @AuthenticationPrincipal AppUserDetails me) {
        shelf.order(me.getId(), id, request.games());
        return shelf(me);
    }

    @PutMapping("/collections/{id}/share")
    public Shelf share(@PathVariable long id, @RequestBody Share request, @AuthenticationPrincipal AppUserDetails me) {
        shelf.share(me.getId(), id, request.shared());
        return shelf(me);
    }

    // --- One change to many games ----------------------------------------------------------------

    public enum Action { STATUS, OWNED, WISHLIST, FAVOURITE, TAG, UNTAG, COLLECT, UNCOLLECT, REMOVE, RESTORE }

    /** @param value the status, YES/NO/UNKNOWN, or the id of the tag or collection */
    public record Bulk(@NotEmpty(message = "Pick at least one game.") @Size(max = 1000) List<String> games,
                       @NotNull Action action, String value, LocalDate day) {}

    public record Failure(String gameSlug, String message) {}

    public record BulkResult(List<String> done, List<Failure> failed) {}

    /** Each game is saved on its own: one that fails doesn't stop the others, and is reported. */
    @PostMapping("/bulk")
    public BulkResult bulk(@Valid @RequestBody Bulk request, @AuthenticationPrincipal AppUserDetails me) {
        long userId = me.getId();
        String value = request.value() == null ? "" : request.value();
        Consumer<String> change;
        try {
            change = switch (request.action()) {
                case STATUS -> {
                    LibraryStatus status = LibraryStatus.valueOf(value);
                    yield slug -> library.update(userId, slug, new Update(status, null, null, null, null, null, request.day()));
                }
                case OWNED -> slug -> shelf.mark(userId, slug, null, null, value);
                case WISHLIST -> slug -> shelf.mark(userId, slug, null, Boolean.valueOf(value), null);
                case FAVOURITE -> slug -> shelf.mark(userId, slug, Boolean.valueOf(value), null, null);
                case TAG -> {
                    long tag = Long.parseLong(value);
                    yield slug -> shelf.setTagged(userId, tag, slug, true);
                }
                case UNTAG -> {
                    long tag = Long.parseLong(value);
                    yield slug -> shelf.setTagged(userId, tag, slug, false);
                }
                case COLLECT -> {
                    long collection = Long.parseLong(value);
                    yield slug -> shelf.addToCollection(userId, collection, slug);
                }
                case UNCOLLECT -> {
                    long collection = Long.parseLong(value);
                    yield slug -> shelf.removeFromCollection(userId, collection, slug);
                }
                case REMOVE -> slug -> library.remove(userId, slug);
                case RESTORE -> slug -> library.restore(userId, slug);
            };
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Pick one of the listed options.");
        }
        List<String> done = new ArrayList<>();
        List<Failure> failed = new ArrayList<>();
        for (String slug : request.games().stream().distinct().toList()) {
            try {
                change.accept(slug);
                done.add(slug);
            } catch (ResponseStatusException e) {
                failed.add(new Failure(slug, e.getReason()));
            }
        }
        return new BulkResult(done, failed);
    }

    // --- Files -----------------------------------------------------------------------------------

    @GetMapping("/library-file")
    public ResponseEntity<String> export(@RequestParam(defaultValue = "json") String format,
                                         @AuthenticationPrincipal AppUserDetails me) {
        boolean csv = format.equals("csv");
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(csv ? "text/csv;charset=UTF-8" : "application/json;charset=UTF-8"))
                .header("Content-Disposition", "attachment; filename=\"gamelarp-library." + (csv ? "csv" : "json") + "\"")
                .header("Cache-Control", "no-store")
                .body(csv ? files.csv(me.getId()) : files.json(me.getId()));
    }

    /** With "preview" true nothing is saved; the answer says what would happen. */
    @PostMapping("/library-file")
    public LibraryFiles.Report importFile(@Valid @RequestBody LibraryFiles.Import request, @AuthenticationPrincipal AppUserDetails me) {
        return files.run(me.getId(), request);
    }
}
