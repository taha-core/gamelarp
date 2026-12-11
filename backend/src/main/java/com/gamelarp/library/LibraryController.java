package com.gamelarp.library;

import com.gamelarp.account.AppUserDetails;
import com.gamelarp.catalog.GameCatalog;
import com.gamelarp.library.LibraryRequests.Add;
import com.gamelarp.library.LibraryRequests.Entry;
import com.gamelarp.library.LibraryRequests.Update;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * The logged-in player's own library. SecurityConfig only lets logged-in players in, and every
 * query is limited to their user id, so nobody can see or change another player's library.
 */
@RestController
@RequestMapping("/api/library")
public class LibraryController {

    private final LibraryRepository library;
    private final GameCatalog catalog;

    public LibraryController(LibraryRepository library, GameCatalog catalog) {
        this.library = library;
        this.catalog = catalog;
    }

    @GetMapping
    public List<Entry> list(@AuthenticationPrincipal AppUserDetails me) {
        return library.findByUserIdOrderByAddedAtDescIdDesc(me.getId()).stream().map(Entry::from).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Entry add(@Valid @RequestBody Add request, @AuthenticationPrincipal AppUserDetails me) {
        String slug = request.gameSlug().trim();
        if (!catalog.contains(slug)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "There is no game called \"" + slug + "\".");
        }
        if (library.existsByUserIdAndGameSlug(me.getId(), slug)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "That game is already in your library.");
        }
        LibraryEntry entry = new LibraryEntry(me.getId(), slug, request.status());
        if (request.hoursPlayed() != null) {
            entry.setHoursPlayed(request.hoursPlayed());
        }
        entry.setNotes(cleanNotes(request.notes()));
        return Entry.from(library.save(entry));
    }

    @PatchMapping("/{slug}")
    @Transactional
    public Entry update(@PathVariable String slug, @Valid @RequestBody Update request,
                        @AuthenticationPrincipal AppUserDetails me) {
        LibraryEntry entry = find(me, slug);
        if (request.status() != null) {
            entry.setStatus(request.status());
        }
        if (request.hoursPlayed() != null) {
            entry.setHoursPlayed(request.hoursPlayed());
        }
        if (request.notes() != null) {
            entry.setNotes(cleanNotes(request.notes()));
        }
        return Entry.from(library.saveAndFlush(entry));
    }

    @DeleteMapping("/{slug}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void remove(@PathVariable String slug, @AuthenticationPrincipal AppUserDetails me) {
        library.delete(find(me, slug));
    }

    private LibraryEntry find(AppUserDetails me, String slug) {
        return library.findByUserIdAndGameSlug(me.getId(), slug)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "That game is not in your library."));
    }

    /** Trims notes; an empty note is stored as no note. */
    private static String cleanNotes(String notes) {
        if (notes == null) {
            return null;
        }
        String trimmed = notes.strip();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
