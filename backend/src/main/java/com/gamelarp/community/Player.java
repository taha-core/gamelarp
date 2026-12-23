package com.gamelarp.community;

/**
 * Somebody as other players see them next to what they wrote or did. open: whether their profile
 * page is meant for others at all. A closed profile shows the name and nothing else.
 */
public record Player(String username, String displayName, String avatar, boolean open) {

    /** What to select and join for {@link #of}, with users as u. */
    public static final String COLUMNS = "u.username, u.display_name, pr.avatar, "
            + "(COALESCE(ps.profile_visibility, 'PRIVATE') <> 'PRIVATE') AS open_profile";
    public static final String JOIN =
            " LEFT JOIN profiles pr ON pr.user_id = u.id LEFT JOIN user_settings ps ON ps.user_id = u.id ";

    /** Null for a deleted player or a guest. */
    public static Player of(String username, String displayName, String avatar, Boolean open) {
        boolean shown = Boolean.TRUE.equals(open);
        return username == null ? null : new Player(username, shown ? displayName : null, shown ? avatar : null, shown);
    }

    public String name() {
        return displayName == null ? username : displayName;
    }
}
