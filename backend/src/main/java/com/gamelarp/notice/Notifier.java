package com.gamelarp.notice;

import java.util.List;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Tells a player something, once per dedupe key however often it is reported. Players can switch
 * every category off except ACCOUNT, and choose which ones also arrive by email.
 */
@Component
public class Notifier {
    public static final String ACCOUNT = "ACCOUNT";
    public static final String SOCIAL = "SOCIAL";
    public static final String PROGRESS = "PROGRESS";
    public static final String DEALS = "DEALS";
    public static final String SYNC = "SYNC";
    public static final List<String> OPTIONAL = List.of(SOCIAL, PROGRESS, DEALS, SYNC);

    private record Reader(String email, boolean verified, String muted, String mailed) {}

    private final JdbcClient db;
    private final Mailer mailer;
    private final String siteUrl;

    public Notifier(JdbcClient db, Mailer mailer, @Value("${gamelarp.site-url}") String siteUrl) {
        this.db = db;
        this.mailer = mailer;
        this.siteUrl = siteUrl;
    }

    /** Returns false if the player already knows or doesn't want to. The link is a path on the site. */
    public boolean send(long userId, String category, String dedupeKey, String text, String link) {
        Reader reader = db.sql("""
                        SELECT u.email, u.email_verified_at IS NOT NULL AS verified,
                               COALESCE(s.muted_categories, '') AS muted, COALESCE(s.email_categories, '') AS mailed
                        FROM users u LEFT JOIN user_settings s ON s.user_id = u.id WHERE u.id = ?""")
                .param(userId).query(Reader.class).optional().orElse(null);
        if (reader == null || !category.equals(ACCOUNT) && Set.of(reader.muted().split(",")).contains(category)) {
            return false;
        }
        String shown = text.length() > 300 ? text.substring(0, 299) + "…" : text;
        try {
            int added = db.sql("""
                            INSERT INTO notifications (user_id, category, dedupe_key, text, link)
                            SELECT u.id, :category, :key, :text, :link FROM users u WHERE u.id = :user
                            AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = :user AND n.dedupe_key = :key)""")
                    .param("category", category).param("key", dedupeKey).param("text", shown).param("link", link)
                    .param("user", userId).update();
            if (added == 0) {
                return false;
            }
        } catch (DuplicateKeyException alreadyThere) {
            // shortcut: only when the same event is handled twice in the same instant. PostgreSQL then
            // undoes the caller's transaction as well; use a savepoint here if that ever shows up.
            return false;
        }
        // Account news go to the address the player had verified; AccountMail also writes to old ones.
        if (reader.verified() && (category.equals(ACCOUNT) || Set.of(reader.mailed().split(",")).contains(category))) {
            mailer.send(reader.email(), "GameLarp: " + shown.lines().findFirst().orElse("news"), shown
                    + (link == null ? "" : "\n\n" + siteUrl + link)
                    + (category.equals(ACCOUNT) ? "" : "\n\nStop these emails: " + siteUrl + "/account?view=settings"));
        }
        return true;
    }
}
