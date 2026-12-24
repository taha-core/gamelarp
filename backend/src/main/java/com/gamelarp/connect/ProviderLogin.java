package com.gamelarp.connect;

import com.gamelarp.account.AccountService;
import com.gamelarp.account.RegisterRequest;
import com.gamelarp.account.TwoFactor;
import com.gamelarp.account.User;
import com.gamelarp.account.UserRepository;
import com.gamelarp.account.UserResponse;
import com.gamelarp.connect.Provider.Identity;
import com.gamelarp.feature.Feature;
import com.gamelarp.security.LoginSession;
import com.gamelarp.web.RateLimit;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.io.Serializable;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * Logging in and signing up with Steam or Discord. Only a connected account logs somebody in: an
 * email that looks the same never does, because nobody has proved it.
 */
@RestController
@Feature("connections")
@RequestMapping("/api/auth/with")
public class ProviderLogin {
    private static final String VISITOR = ProviderLogin.class.getName() + ".visitor";

    public record Start(@Size(max = 300) String next) {}

    /** Who the provider says this is, and what is still missing: a USERNAME, or the CODE of two-factor login. */
    public record Arrival(String provider, String name, String needs) {}

    public record Finish(@Size(min = 3, max = 20, message = RegisterRequest.USERNAME)
                         @Pattern(regexp = "[A-Za-z0-9_]*", message = RegisterRequest.USERNAME) String username, String code) {}

    /** userId is null for somebody new. */
    private record Visitor(String provider, String externalId, String name, Long userId, Instant until) implements Serializable {}

    private record Known(long id, long userId, boolean updates) {}

    private final List<Provider> providers;
    private final JdbcClient db;
    private final UserRepository users;
    private final AccountService accounts;
    private final TwoFactor twoFactor;
    private final LoginSession login;
    private final SyncJobs jobs;
    private final RateLimit limits;
    private final ReturnPage returnPage;
    private final TransactionTemplate together;

    ProviderLogin(List<Provider> providers, JdbcClient db, UserRepository users, AccountService accounts, TwoFactor twoFactor,
                  LoginSession login, SyncJobs jobs, RateLimit limits, ReturnPage returnPage, TransactionTemplate together) {
        this.providers = providers.stream().sorted((a, b) -> b.name().compareTo(a.name())).toList();
        this.db = db;
        this.users = users;
        this.accounts = accounts;
        this.twoFactor = twoFactor;
        this.login = login;
        this.jobs = jobs;
        this.limits = limits;
        this.returnPage = returnPage;
        this.together = together;
    }

    /** The providers the login page can offer. */
    @GetMapping
    public List<String> offered() {
        return providers.stream().filter(Provider::logsIn).map(Provider::name).toList();
    }

    @PostMapping("/{name}/start")
    public Connections.LoginPage start(@PathVariable String name, @Valid @RequestBody Start start, HttpServletRequest request, HttpSession session) {
        Provider provider = providers.stream().filter(p -> p.name().equalsIgnoreCase(name) && p.logsIn()).findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT, "This server can't log you in with that yet."));
        limits.check("with:" + request.getRemoteAddr(), 60, Duration.ofHours(1));
        return returnPage.visit(provider, Pending.start(session, provider.name(), 0, start.next()));
    }

    /** The provider has confirmed who this is. Returns what the login page has to show, or null when they are in. */
    String arrive(Pending pending, Identity who, HttpServletRequest request, HttpServletResponse response) {
        String name = Connections.shortened(who.name());
        Known known = known(pending.provider(), who.id());
        User user = known == null ? null : users.findById(known.userId()).orElseThrow();
        if (user != null && user.getSuspendedAt() != null) {
            return "outcome=suspended";
        }
        if (user == null || user.getTotpEnabledAt() != null) {
            request.getSession().setAttribute(VISITOR,
                    new Visitor(pending.provider(), who.id(), name, user == null ? null : user.getId(), Instant.now().plusSeconds(900)));
            return "step=finish";
        }
        enter(known, name, request, response);
        return null;
    }

    @GetMapping("/visitor")
    public Arrival visitor(HttpServletRequest request) {
        Visitor visitor = current(request);
        return new Arrival(visitor.provider(), visitor.name(), visitor.userId() == null ? "USERNAME" : "CODE");
    }

    /** Makes the account of somebody new, or takes the code of somebody with two-factor login. */
    @PostMapping("/finish")
    public UserResponse finish(@Valid @RequestBody Finish finish, HttpServletRequest request, HttpServletResponse response) {
        Visitor visitor = current(request);
        if (visitor.userId() == null) {
            join(visitor, finish.username());
        } else {
            limits.check("with-code:" + visitor.userId(), 10, Duration.ofMinutes(15));
            if (finish.code() == null || !twoFactor.use(visitor.userId(), finish.code())) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "That code isn't right, or was used already. Try the next one.");
            }
            limits.forget("with-code:" + visitor.userId());
        }
        // Read again: it may have been disconnected or suspended while the page was open.
        Known known = known(visitor.provider(), visitor.externalId());
        User user = known == null ? null : users.findById(known.userId()).orElse(null);
        if (user == null || user.getSuspendedAt() != null) {
            throw gone();
        }
        enter(known, visitor.name(), request, response);
        return UserResponse.from(user);
    }

    private void join(Visitor visitor, String username) {
        if (username == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, RegisterRequest.USERNAME);
        }
        if (accounts.usernameTaken(username, 0)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "That username is already taken.");
        }
        // Both or neither: without the connection nobody could log in to the account.
        together.executeWithoutResult(tx -> {
            User user = users.save(new User(username, null, null));
            try {
                db.sql("INSERT INTO connections (user_id, provider, external_id, display_name) VALUES (?, ?, ?, ?)")
                        .params(user.getId(), visitor.provider(), visitor.externalId(), visitor.name()).update();
            } catch (DuplicateKeyException e) {
                throw gone();
            }
        });
    }

    private void enter(Known known, String name, HttpServletRequest request, HttpServletResponse response) {
        request.getSession().removeAttribute(VISITOR);
        db.sql("UPDATE connections SET display_name = COALESCE(?, display_name) WHERE id = ?").params(name, known.id()).update();
        if (known.updates()) {
            jobs.enqueue(known.id());
        }
        login.begin(known.userId(), request, response);
    }

    /** updates: the player wants their games kept up to date, so a login is a good moment for it. */
    private Known known(String provider, String externalId) {
        return db.sql("SELECT id, user_id, auto_sync = TRUE AND importing = TRUE AND provider = 'STEAM' AS updates FROM connections WHERE provider = ? AND external_id = ?")
                .params(provider, externalId).query(Known.class).optional().orElse(null);
    }

    private static Visitor current(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session == null || !(session.getAttribute(VISITOR) instanceof Visitor visitor) || visitor.until().isBefore(Instant.now())) {
            throw gone();
        }
        return visitor;
    }

    private static ResponseStatusException gone() {
        return new ResponseStatusException(HttpStatus.GONE, "That took too long. Start again.");
    }
}
