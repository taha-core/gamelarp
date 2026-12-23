package com.gamelarp.library;

import com.gamelarp.account.AppUserDetails;
import com.gamelarp.library.LibraryRequests.Add;
import com.gamelarp.library.LibraryRequests.Entry;
import com.gamelarp.library.LibraryRequests.Nudge;
import com.gamelarp.library.LibraryRequests.RunUpdate;
import com.gamelarp.library.LibraryRequests.Session;
import com.gamelarp.library.LibraryRequests.SessionUpdate;
import com.gamelarp.library.LibraryRequests.Update;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * The logged-in player's own library. SecurityConfig only lets logged-in players in, and every
 * query is limited to their user id, so nobody can see or change another player's library.
 */
@RestController
@RequestMapping("/api/library")
public class LibraryController {
    private final LibraryService library;

    public LibraryController(LibraryService library) {
        this.library = library;
    }

    @GetMapping
    public List<Entry> list(@AuthenticationPrincipal AppUserDetails me) {
        return library.list(me.getId());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Entry add(@Valid @RequestBody Add request, @AuthenticationPrincipal AppUserDetails me) {
        return library.add(me.getId(), request.gameSlug().trim(), request.status(), request.hoursPlayed(), request.notes());
    }

    @PatchMapping("/{slug}")
    public Entry update(@PathVariable String slug, @Valid @RequestBody Update request,
                        @AuthenticationPrincipal AppUserDetails me) {
        return library.update(me.getId(), slug, request);
    }

    @DeleteMapping("/{slug}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(@PathVariable String slug, @AuthenticationPrincipal AppUserDetails me) {
        library.remove(me.getId(), slug);
    }

    /** Undo of the call above. */
    @PostMapping("/{slug}/restore")
    public Entry restore(@PathVariable String slug, @AuthenticationPrincipal AppUserDetails me) {
        return library.restore(me.getId(), slug);
    }

    @PatchMapping("/{slug}/runs/{id}")
    public Entry updateRun(@PathVariable String slug, @PathVariable long id, @Valid @RequestBody RunUpdate request,
                           @AuthenticationPrincipal AppUserDetails me) {
        return library.updateRun(me.getId(), slug, id, request);
    }

    @GetMapping("/sessions")
    public List<Session> sessions(@AuthenticationPrincipal AppUserDetails me) {
        return library.sessions(me.getId());
    }

    @PostMapping("/{slug}/sessions")
    public Entry addSession(@PathVariable String slug, @Valid @RequestBody SessionUpdate request,
                            @AuthenticationPrincipal AppUserDetails me) {
        return library.addSession(me.getId(), slug, request);
    }

    @PutMapping("/{slug}/sessions/{id}")
    public Entry updateSession(@PathVariable String slug, @PathVariable long id, @Valid @RequestBody SessionUpdate request,
                               @AuthenticationPrincipal AppUserDetails me) {
        return library.updateSession(me.getId(), slug, id, request);
    }

    @DeleteMapping("/{slug}/sessions/{id}")
    public Entry deleteSession(@PathVariable String slug, @PathVariable long id, @AuthenticationPrincipal AppUserDetails me) {
        return library.deleteSession(me.getId(), slug, id);
    }

    @PostMapping("/{slug}/nudge")
    public Entry nudge(@PathVariable String slug, @Valid @RequestBody Nudge request,
                       @AuthenticationPrincipal AppUserDetails me) {
        return library.nudge(me.getId(), slug, request.hours(), request.day());
    }
}
