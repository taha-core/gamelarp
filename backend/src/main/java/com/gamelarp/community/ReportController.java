package com.gamelarp.community;

import com.gamelarp.account.AppUserDetails;
import com.gamelarp.feature.Feature;
import com.gamelarp.web.MessageResponse;
import com.gamelarp.web.RateLimit;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Duration;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** Tells the moderators about something. The person it is about never hears who did. */
@RestController
@Feature("community")
public class ReportController {
    public enum Type { PLAYER, REVIEW, THREAD, REPLY, LISTING }

    /** target: a username for a player, an id for everything else. */
    public record Report(
            @NotNull Type type, @NotBlank String target,
            @NotNull(message = REASON) @Pattern(regexp = "SPAM|ABUSE|SPOILERS|OTHER", message = REASON) String reason,
            @Size(max = 500, message = "Keep it under 500 characters.") String details) {
        static final String REASON = "Say what's wrong with it.";
    }

    private final JdbcClient db;
    private final People people;
    private final Discussions discussions;
    private final RateLimit limits;

    public ReportController(JdbcClient db, People people, Discussions discussions, RateLimit limits) {
        this.db = db;
        this.people = people;
        this.discussions = discussions;
        this.limits = limits;
    }

    @PostMapping("/api/me/reports")
    public MessageResponse report(@AuthenticationPrincipal AppUserDetails me, @Valid @RequestBody Report report) {
        limits.check("report:" + me.getId(), 20, Duration.ofHours(1));
        long target = switch (report.type()) {
            case PLAYER -> {
                Long player = people.find(report.target());
                if (player == null || player == me.getId()) {
                    throw PeopleController.gone();
                }
                yield player;
            }
            case LISTING -> {
                long id = number(report.target());
                if (db.sql("SELECT COUNT(*) FROM listings WHERE id = ? AND state <> 'HIDDEN'").param(id).query(Integer.class).single() == 0) {
                    throw Discussions.gone();
                }
                yield id;
            }
            default -> {
                long id = number(report.target());
                discussions.author(Discussions.Target.valueOf(report.type().name()), id, 0);
                yield id;
            }
        };
        String details = report.details() == null || report.details().isBlank() ? null : report.details().strip();
        int known = db.sql("SELECT COUNT(*) FROM reports WHERE reporter_id = ? AND target_type = ? AND target_id = ?")
                .params(me.getId(), report.type().name(), target).query(Integer.class).single();
        if (known == 0) {
            db.sql("INSERT INTO reports (reporter_id, target_type, target_id, reason, details) VALUES (?, ?, ?, ?, ?)")
                    .params(me.getId(), report.type().name(), target, report.reason(), details).update();
        }
        return new MessageResponse("Thanks. A moderator will look at it.");
    }

    private static long number(String text) {
        try {
            return Long.parseLong(text);
        } catch (NumberFormatException e) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "That post is gone.");
        }
    }
}
