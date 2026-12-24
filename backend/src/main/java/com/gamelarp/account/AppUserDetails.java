package com.gamelarp.account;

import java.util.Collection;
import java.util.List;
import java.util.Objects;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

/** The logged-in player as Spring Security sees it. Kept in the session, so it holds no entity. */
public class AppUserDetails implements UserDetails {
    private static final long serialVersionUID = 1;

    private final long id;
    private final String email;
    private final String passwordHash;
    private final String role;
    private final int sessionVersion;
    /** Why the account is suspended, or null when it isn't. */
    private final String suspended;
    private final boolean twoFactor;

    AppUserDetails(User user) {
        this.id = user.getId();
        this.email = user.getEmail() == null ? "#" + user.getId() : user.getEmail();
        this.passwordHash = user.getPasswordHash();
        this.role = user.getRole();
        this.sessionVersion = user.getSessionVersion();
        this.suspended = user.getSuspendedAt() == null ? null : Objects.requireNonNullElse(user.getSuspendedReason(), "");
        this.twoFactor = user.getTotpEnabledAt() != null;
    }

    /** Not a Long: two of those are only equal with == up to 127. */
    public long getId() {
        return id;
    }

    /** Players log in with their email address. Those without one have their number here. */
    @Override
    public String getUsername() {
        return email;
    }

    @Override
    public String getPassword() {
        return passwordHash;
    }

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        return List.of(new SimpleGrantedAuthority("ROLE_" + role));
    }

    public String getRole() {
        return role;
    }

    public boolean isStaff() {
        return !role.equals("PLAYER");
    }

    public int getSessionVersion() {
        return sessionVersion;
    }

    public String getSuspended() {
        return suspended;
    }

    public boolean isTwoFactor() {
        return twoFactor;
    }
}
