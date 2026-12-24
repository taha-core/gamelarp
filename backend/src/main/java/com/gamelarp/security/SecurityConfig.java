package com.gamelarp.security;

import com.gamelarp.account.AppUserDetailsService;
import com.gamelarp.account.TwoFactor;
import com.gamelarp.web.RateLimit;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.HeadersConfigurer;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.AnonymousAuthenticationFilter;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy;
import org.springframework.security.web.savedrequest.NullRequestCache;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

/**
 * Accounts use a normal server session (the SESSION cookie, HttpOnly) after logging in with
 * email and password (or with Steam or Discord, see ProviderLogin). The site and its pages are public; /api/library and /api/me need a logged-in
 * player, /api/staff a moderator or administrator, and /api/admin an administrator.
 * The React app guards the /my-library page itself.
 */
@Configuration
public class SecurityConfig {

    private static final String CONTENT_SECURITY_POLICY = String.join("; ",
            "default-src 'self'",
            "script-src 'self'",
            // React style={...} props and the toast library's injected <style> are inline styles.
            "style-src 'self' 'unsafe-inline'",
            // The moving logo turns its own outline into a blob: picture in the browser.
            // Steam has the large banners and screenshots of most games.
            "img-src 'self' data: blob: https://shared.akamai.steamstatic.com",
            // Trailers, once somebody asks for one.
            "media-src 'self' https://video.akamai.steamstatic.com",
            "connect-src 'self'",
            "object-src 'none'",
            "base-uri 'self'",
            "form-action 'self'",
            "frame-ancestors 'none'");

    /** BCrypt today; the {bcrypt} prefix in each stored hash lets the algorithm be upgraded later. */
    @Bean
    PasswordEncoder passwordEncoder() {
        return PasswordEncoderFactories.createDelegatingPasswordEncoder();
    }

    /** Other addresses the site may be served from (gamelarp.allowed-origins). None by default. */
    @Bean
    CorsConfigurationSource corsConfigurationSource(@Value("${gamelarp.allowed-origins}") List<String> origins) {
        CorsConfiguration cors = new CorsConfiguration();
        cors.setAllowedOrigins(origins);
        cors.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE"));
        cors.setAllowedHeaders(List.of("Content-Type", "X-XSRF-TOKEN"));
        cors.setAllowCredentials(true);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        if (!origins.isEmpty()) {
            source.registerCorsConfiguration("/api/**", cors);
        }
        return source;
    }

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, JsonSecurityHandlers handlers, AppUserDetailsService accounts,
                                            PasswordEncoder passwords, TwoFactor twoFactor, RateLimit limits,
                                            LoginSession session, JdbcClient db) throws Exception {
        http
            // The only way in with a password. With authenticationProvider() Spring would ask its own password check
            // after this one refused, and that knows nothing about codes and suspensions.
            .authenticationManager(new ProviderManager(new LoginProvider(accounts, passwords, twoFactor, limits)))
            .addFilterBefore(new AccountStateFilter(accounts, session, handlers, db), AnonymousAuthenticationFilter.class)
            // Only matters for a site on another address; see CorsConfigurationSource below.
            .cors(Customizer.withDefaults())
            .csrf(csrf -> csrf
                .csrfTokenRepository(CookieCsrfTokenRepository.withHttpOnlyFalse())
                .csrfTokenRequestHandler(new SpaCsrfTokenRequestHandler()))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/api/library", "/api/library/**", "/api/me/**").authenticated()
                .requestMatchers("/api/staff/**").hasAnyRole("MODERATOR", "ADMIN")
                .requestMatchers("/api/admin/**").hasRole("ADMIN")
                .anyRequest().permitAll())
            .formLogin(form -> form
                // The React app has its own /login page; naming it here also stops Spring
                // Security from generating its default login page at the same address.
                .loginPage("/login")
                .loginProcessingUrl("/api/auth/login")
                .usernameParameter("email")
                .passwordParameter("password")
                .authenticationDetailsSource((HttpServletRequest request) ->
                        new LoginProvider.Details(request.getParameter("code"), request.getRemoteAddr()))
                .successHandler(handlers::loginSuccess)
                .failureHandler(handlers::loginFailure)
                .permitAll())
            .logout(logout -> logout
                .logoutUrl("/api/auth/logout")
                .logoutSuccessHandler(handlers::logoutSuccess))
            .exceptionHandling(ex -> ex
                .authenticationEntryPoint(handlers::notLoggedIn)
                .accessDeniedHandler(handlers::accessDenied))
            // Don't create a session just to remember a refused API call.
            .requestCache(cache -> cache.requestCache(new NullRequestCache()))
            .headers(headers -> headers
                .contentSecurityPolicy(csp -> csp.policyDirectives(CONTENT_SECURITY_POLICY))
                .frameOptions(HeadersConfigurer.FrameOptionsConfig::deny)
                .referrerPolicy(referrer -> referrer.policy(ReferrerPolicy.SAME_ORIGIN))
                .permissionsPolicyHeader(allow -> allow.policy("camera=(), microphone=(), geolocation=(), payment=(), usb=()")));
        return http.build();
    }
}
