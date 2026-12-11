package com.gamelarp.account;

import java.util.Collection;
import java.util.List;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

/** The logged-in player as Spring Security sees it. Kept in the session, so it holds no entity. */
public class AppUserDetails implements UserDetails {

    private static final List<GrantedAuthority> PLAYER = List.of(new SimpleGrantedAuthority("ROLE_PLAYER"));

    private final Long id;
    private final String email;
    private final String passwordHash;

    AppUserDetails(User user) {
        this.id = user.getId();
        this.email = user.getEmail();
        this.passwordHash = user.getPasswordHash();
    }

    public Long getId() {
        return id;
    }

    /** Players log in with their email address. */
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
        return PLAYER;
    }
}
