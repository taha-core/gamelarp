package com.gamelarp.community;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Who may see what of whom. Everything one player sees of another goes through here, or through
 * the same conditions in SQL ({@link #VISIBLE}).
 */
@Component
public class People {
    /** What a player decides about their profile, activity or collections. */
    public enum Visibility { PRIVATE, FRIENDS, PUBLIC }

    /**
     * SQL for "the viewer may see something of player u": u isn't suspended, nobody blocked the
     * other, and the setting named in %s allows it. Needs :me, which is 0 for a guest.
     */
    public static final String VISIBLE = """
            (u.id = :me OR (u.suspended_at IS NULL
              AND NOT EXISTS (SELECT 1 FROM player_blocks b WHERE b.kind = 'BLOCK'
                AND ((b.user_id = :me AND b.other_id = u.id) OR (b.user_id = u.id AND b.other_id = :me)))
              AND (%1$s = 'PUBLIC' OR (%1$s = 'FRIENDS' AND EXISTS (SELECT 1 FROM friendships f
                WHERE f.accepted_at IS NOT NULL AND ((f.low_id = u.id AND f.high_id = :me)
                  OR (f.high_id = u.id AND f.low_id = :me)))))))""";

    /** SQL for "no block between the viewer and player %s", for things anybody may read. */
    public static final String NOT_BLOCKED = """
            NOT EXISTS (SELECT 1 FROM player_blocks b WHERE b.kind = 'BLOCK'
              AND ((b.user_id = :me AND b.other_id = %1$s) OR (b.user_id = %1$s AND b.other_id = :me)))""";

    private final JdbcClient db;

    public People(JdbcClient db) {
        this.db = db;
    }

    /** One of them blocked the other. It works both ways, and neither is told. */
    public boolean blocked(long a, long b) {
        return exists("SELECT COUNT(*) FROM player_blocks WHERE kind = 'BLOCK' "
                + "AND ((user_id = ? AND other_id = ?) OR (user_id = ? AND other_id = ?))", a, b, b, a);
    }

    public boolean muted(long user, long other) {
        return exists("SELECT COUNT(*) FROM player_blocks WHERE user_id = ? AND other_id = ?", user, other);
    }

    public boolean friends(long a, long b) {
        return exists("SELECT COUNT(*) FROM friendships WHERE low_id = ? AND high_id = ? AND accepted_at IS NOT NULL",
                Math.min(a, b), Math.max(a, b));
    }

    /** The account with this name, or the one that used to have it. Suspended accounts count as gone. */
    public Long find(String username) {
        return db.sql("SELECT id FROM users WHERE LOWER(username) = LOWER(:name) AND suspended_at IS NULL")
                .param("name", username).query(Long.class).optional()
                .or(() -> db.sql("SELECT h.user_id FROM username_history h JOIN users u ON u.id = h.user_id "
                        + "WHERE LOWER(h.username) = LOWER(:name) AND u.suspended_at IS NULL")
                        .param("name", username).query(Long.class).optional())
                .orElse(null);
    }

    public Player player(long user) {
        return db.sql("SELECT " + Player.COLUMNS + " FROM users u" + Player.JOIN + "WHERE u.id = ?").param(user)
                .query((rs, n) -> Player.of(rs.getString(1), rs.getString(2), rs.getString(3), rs.getBoolean(4))).single();
    }

    /** One of "profile", "activity" or "collection". Private until the player chose something else. */
    public Visibility setting(long user, String what) {
        return db.sql("SELECT " + what + "_visibility FROM user_settings WHERE user_id = ?").param(user)
                .query(String.class).optional().map(Visibility::valueOf).orElse(Visibility.PRIVATE);
    }

    public boolean active(long user) {
        return exists("SELECT COUNT(*) FROM users WHERE id = ? AND suspended_at IS NULL", user);
    }

    /** Whether viewer (null: a guest) may see something of owner's that has this setting. */
    public boolean canSee(Long viewer, long owner, Visibility setting) {
        if (viewer != null && viewer == owner) {
            return true;
        }
        if (setting == Visibility.PRIVATE || !active(owner) || (viewer != null && blocked(viewer, owner))) {
            return false;
        }
        return setting == Visibility.PUBLIC || (viewer != null && friends(viewer, owner));
    }

    private boolean exists(String count, Object... params) {
        return db.sql(count).params(params).query(Integer.class).single() > 0;
    }
}
