package com.gamelarp.connect;

import com.gamelarp.account.AccountController.Proof;
import com.gamelarp.account.AccountService;
import com.gamelarp.account.AppUserDetails;
import com.gamelarp.connect.SyncJobs.Preview;
import com.gamelarp.feature.Feature;
import com.gamelarp.library.LibraryService;
import com.gamelarp.library.LibraryStatus;
import com.gamelarp.notice.Notifier;
import com.gamelarp.web.RateLimit;
import com.gamelarp.web.Remote.Kind;
import com.gamelarp.web.Remote.Trouble;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.constraints.Size;
import jakarta.validation.Valid;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** Accounts at other places a player connected, and what GameLarp may do with them. */
@RestController
@Feature("connections")
public class Connections {
    /**
     * configured is false while the server has no keys for it; logsIn says whether it can log players in. The state is CONNECTED or PRIVATE.
     * syncing is true while a job waits or runs; retryAt says when, if the last try failed.
     */
    public record Connection(String provider, boolean configured, boolean logsIn, boolean connected, String externalId, String name, String state,
                             boolean showOnProfile, boolean autoSync, boolean importing, Instant lastSuccessAt, String lastResult,
                             String lastError, boolean syncing, Instant retryAt) {}

    public record Change(Boolean showOnProfile, Boolean autoSync) {}

    /** The status for played and for unplayed games; null leaves such games out. */
    public record Import(LibraryStatus playedAs, LibraryStatus unplayedAs, @Size(max = 2000) List<@Size(max = 80) String> skip) {}

    public record LoginPage(String url) {}

    private record Row(long id, String provider, String externalId, String displayName, String state, boolean showOnProfile, boolean autoSync,
                       boolean importing, Instant lastSuccessAt, String lastError) {}

    private record Job(String state, int attempts, Instant runAfter) {}

    private static final Logger log = LoggerFactory.getLogger(Connections.class);
    // Steam can't know whether a game was finished, so those two aren't offered.
    private static final Set<LibraryStatus> PLAYED = Set.of(LibraryStatus.CURRENTLY_PLAYING, LibraryStatus.ON_HOLD, LibraryStatus.PLAN_TO_PLAY);

    private final List<Provider> providers;
    private final JdbcClient db;
    private final SyncJobs jobs;
    private final LibraryService library;
    private final RateLimit limits;
    private final AccountService accounts;
    private final Notifier notifier;
    private final ProviderLogin logins;
    private final ReturnPage returnPage;
    private final String siteUrl;

    public Connections(List<Provider> providers, JdbcClient db, SyncJobs jobs, LibraryService library, RateLimit limits,
                       AccountService accounts, Notifier notifier, ProviderLogin logins, ReturnPage returnPage,
                       @Value("${gamelarp.site-url}") String siteUrl) {
        this.providers = providers.stream().sorted((a, b) -> b.name().compareTo(a.name())).toList();
        this.db = db;
        this.jobs = jobs;
        this.library = library;
        this.limits = limits;
        this.accounts = accounts;
        this.notifier = notifier;
        this.logins = logins;
        this.returnPage = returnPage;
        this.siteUrl = siteUrl;
    }

    @GetMapping("/api/me/connections")
    public List<Connection> list(@AuthenticationPrincipal AppUserDetails me) {
        return providers.stream().map(provider -> one(me.getId(), provider)).toList();
    }

    private Connection one(long userId, Provider provider) {
        Row row = row(userId, provider.name());
        if (row == null) {
            return new Connection(provider.name(), provider.configured(), provider.logsIn(), false, null, null, null, false, false, false, null, null, null, false, null);
        }
        Job open = db.sql("SELECT state, attempts, run_after FROM sync_jobs WHERE connection_id = ? AND slot = TRUE").param(row.id())
                .query(Job.class).optional().orElse(null);
        String result = db.sql("SELECT result FROM sync_jobs WHERE connection_id = ? AND state = 'DONE' ORDER BY id DESC LIMIT 1").param(row.id())
                .query(String.class).optional().orElse(null);
        boolean waits = open != null && open.attempts() > 0 && open.state().equals("WAITING") && open.runAfter().isAfter(Instant.now());
        return new Connection(provider.name(), provider.configured(), provider.logsIn(), true, row.externalId(), row.displayName(), row.state(), row.showOnProfile(),
                row.autoSync(), row.importing(), row.lastSuccessAt(), result, row.lastError(), open != null, waits ? open.runAfter() : null);
    }

    private Row row(long userId, String provider) {
        return db.sql("SELECT id, provider, external_id, display_name, state, show_on_profile, auto_sync, importing, last_success_at, last_error "
                + "FROM connections WHERE user_id = ? AND provider = ?").params(userId, provider).query(Row.class).optional().orElse(null);
    }

    // --- Connecting ------------------------------------------------------------------------------

    /**
     * The browser goes to this address next. What comes back only counts in the same login. Asks for
     * the password, because the account connected here can log in afterwards.
     */
    @PostMapping("/api/me/connections/{name}/start")
    public LoginPage start(@PathVariable String name, @RequestBody Proof proof, @AuthenticationPrincipal AppUserDetails me, HttpSession session) {
        Provider provider = provider(name);
        if (!provider.configured() && !provider.logsIn()) {
            throw error(HttpStatus.CONFLICT, "This server isn't set up for " + label(provider.name()) + " yet.");
        }
        limits.check("connect:" + me.getId(), 20, Duration.ofHours(1));
        accounts.confirm(me.getId(), proof.password(), proof.code());
        return returnPage.visit(provider, Pending.start(session, provider.name(), me.getId(), null));
    }

    /** Where Steam, Discord and Epic send the browser back to. Ends on the connections page, or on the login page. */
    @GetMapping("/api/connections/{name}/return")
    public ResponseEntity<Void> back(@PathVariable String name, @RequestParam Map<String, String> query,
                                     @AuthenticationPrincipal AppUserDetails me, HttpServletRequest request, HttpServletResponse response) {
        Provider provider = provider(name);
        Pending pending = Pending.take(request.getSession(false));
        boolean login = pending == null ? me == null : pending.userId() == 0;
        String outcome;
        if (pending == null || !pending.fits(provider.name(), query.get("state")) || !login && (me == null || pending.userId() != me.getId())) {
            outcome = "expired";
        } else {
            try {
                Provider.Identity who = provider.confirm(query, returnPage.of(provider), pending.verifier());
                if (login) {
                    String missing = logins.arrive(pending, who, request, response);
                    return loginPage(provider, pending, missing);
                }
                outcome = link(me.getId(), provider.name(), who);
            } catch (Trouble e) {
                log.info("{} login did not work out: {}", provider.name(), e.getMessage());
                outcome = e.kind() == Kind.DENIED ? "denied" : "down";
            }
        }
        return login ? loginPage(provider, pending, "outcome=" + outcome)
                : redirect("/account?view=connections&provider=" + provider.name().toLowerCase(Locale.ROOT) + "&outcome=" + outcome);
    }

    /** The login page sends players who are in on to next, and only follows addresses on this site. */
    private ResponseEntity<Void> loginPage(Provider provider, Pending pending, String missing) {
        String next = pending == null || pending.next() == null ? "" : "&next=" + URLEncoder.encode(pending.next(), StandardCharsets.UTF_8);
        return redirect("/login?provider=" + provider.name().toLowerCase(Locale.ROOT) + (missing == null ? "" : "&" + missing) + next);
    }

    private ResponseEntity<Void> redirect(String path) {
        return ResponseEntity.status(HttpStatus.SEE_OTHER).location(URI.create(siteUrl + path)).build();
    }

    static String shortened(String name) {
        return name == null ? null : name.substring(0, Math.min(100, name.length()));
    }

    private String link(long userId, String provider, Provider.Identity who) {
        String name = shortened(who.name());
        Row old = row(userId, provider);
        if (old != null) {
            if (!old.externalId().equals(who.id())) {
                return "other";
            }
            db.sql("UPDATE connections SET display_name = COALESCE(?, display_name), state = 'CONNECTED', last_error = NULL WHERE id = ?")
                    .params(name, old.id()).update();
            return "connected";
        }
        try {
            db.sql("INSERT INTO connections (user_id, provider, external_id, display_name) VALUES (?, ?, ?, ?)")
                    .params(userId, provider, who.id(), name).update();
            if (provider(provider).logsIn()) {
                notifier.send(userId, Notifier.ACCOUNT, "connected:" + UUID.randomUUID(),
                        label(provider) + " can log you in now. If that wasn't you, disconnect it and change your password", "/account?view=connections");
            }
            return "connected";
        } catch (DuplicateKeyException e) {
            return "taken";
        }
    }

    // --- Using it --------------------------------------------------------------------------------

    @PatchMapping("/api/me/connections/{name}")
    public Connection change(@PathVariable String name, @RequestBody Change change, @AuthenticationPrincipal AppUserDetails me) {
        Provider provider = provider(name);
        Row row = required(me, provider);
        if (Boolean.TRUE.equals(change.autoSync()) && !row.importing()) {
            throw error(HttpStatus.CONFLICT, "Import your games once before you keep them up to date.");
        }
        db.sql("UPDATE connections SET show_on_profile = COALESCE(?, show_on_profile), auto_sync = COALESCE(?, auto_sync) WHERE id = ?")
                .params(change.showOnProfile(), change.autoSync(), row.id()).update();
        return one(me.getId(), provider);
    }

    /** What an import would do, before the player agrees to it. Changes nothing in the library. */
    @GetMapping("/api/me/connections/steam/preview")
    public Preview preview(@AuthenticationPrincipal AppUserDetails me) {
        Row row = required(me, provider("steam"));
        limits.check("preview:" + me.getId(), 20, Duration.ofHours(1));
        try {
            return jobs.preview(me.getId(), row.id(), row.externalId());
        } catch (Steam.Hidden e) {
            jobs.hidden(row.id());
            throw error(HttpStatus.CONFLICT, SyncJobs.HIDDEN);
        } catch (Trouble e) {
            throw error(e.kind() == Kind.BUSY ? HttpStatus.TOO_MANY_REQUESTS : HttpStatus.BAD_GATEWAY,
                    "Steam couldn't be read. " + e.getMessage() + " Nothing was changed.");
        }
    }

    @PostMapping("/api/me/connections/steam/import")
    public Connection start(@Valid @RequestBody Import request, @AuthenticationPrincipal AppUserDetails me) {
        Row row = required(me, provider("steam"));
        for (LibraryStatus status : new LibraryStatus[] {request.playedAs(), request.unplayedAs()}) {
            if (status != null && !PLAYED.contains(status)) {
                throw error(HttpStatus.BAD_REQUEST, "Imported games can go in as Playing, On hold or Plan to play.");
            }
        }
        db.sql("UPDATE connections SET importing = TRUE, played_as = ?, unplayed_as = ?, skipped = ? WHERE id = ?")
                .params(text(request.playedAs()), text(request.unplayedAs()), request.skip() == null ? null : String.join(",", request.skip()), row.id())
                .update();
        return sync(me);
    }

    @PostMapping("/api/me/connections/steam/sync")
    public Connection sync(@AuthenticationPrincipal AppUserDetails me) {
        Provider steam = provider("steam");
        Row row = required(me, steam);
        if (!row(me.getId(), "STEAM").importing()) {
            throw error(HttpStatus.CONFLICT, "Look at what would be imported first.");
        }
        limits.check("sync:" + me.getId(), 12, Duration.ofHours(1));
        jobs.enqueue(row.id());
        return one(me.getId(), steam);
    }

    /** Games, hours, notes and history stay. What only the other account said goes. */
    @DeleteMapping("/api/me/connections/{name}")
    @Transactional
    public Connection disconnect(@PathVariable String name, @AuthenticationPrincipal AppUserDetails me) {
        Provider provider = provider(name);
        // Locks the account before anything is read, so two connections can't go at the same moment and leave no way in.
        boolean password = db.sql("SELECT password_hash IS NOT NULL FROM users WHERE id = ? FOR UPDATE").param(me.getId()).query(Boolean.class).single();
        Row row = required(me, provider);
        if (!password && providers.stream().noneMatch(p -> p != provider && p.logsIn() && row(me.getId(), p.name()) != null)) {
            throw error(HttpStatus.CONFLICT, "Add an email and a password under Account first. Otherwise you couldn't log in anymore.");
        }
        // A job that is writing right now finishes first; one that comes later finds nothing.
        db.sql("SELECT id FROM connections WHERE id = ? FOR UPDATE").param(row.id()).query(Long.class).optional();
        library.dropProvider(me.getId(), provider.name());
        db.sql("DELETE FROM game_achievements WHERE user_id = ? AND source = ?").params(me.getId(), provider.name()).update();
        db.sql("DELETE FROM connections WHERE id = ?").param(row.id()).update();
        return one(me.getId(), provider);
    }

    private Row required(AppUserDetails me, Provider provider) {
        Row row = row(me.getId(), provider.name());
        if (row == null) {
            throw error(HttpStatus.NOT_FOUND, label(provider.name()) + " isn't connected.");
        }
        return row;
    }

    private Provider provider(String name) {
        return providers.stream().filter(p -> p.name().equalsIgnoreCase(name)).findFirst()
                .orElseThrow(() -> error(HttpStatus.NOT_FOUND, "GameLarp can't connect to that."));
    }

    private static String label(String provider) {
        return provider.charAt(0) + provider.substring(1).toLowerCase(Locale.ROOT);
    }

    private static String text(LibraryStatus status) {
        return status == null ? null : status.name();
    }

    private static ResponseStatusException error(HttpStatus status, String message) {
        return new ResponseStatusException(status, message);
    }
}
