package com.gamelarp.security;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.function.Supplier;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.security.web.csrf.CsrfTokenRequestHandler;
import org.springframework.security.web.csrf.XorCsrfTokenRequestAttributeHandler;
import org.springframework.util.StringUtils;

/**
 * CSRF protection for a single-page app, as described in the Spring Security reference
 * ("Integrating with CSRF Protection: Single-Page Applications").
 *
 * <p>The token lives in the XSRF-TOKEN cookie. The React app reads it and sends it back in the
 * X-XSRF-TOKEN header on every POST, PATCH and DELETE. Another site can make the browser send the
 * cookie, but it cannot read it, so it cannot produce the header.
 */
final class SpaCsrfTokenRequestHandler implements CsrfTokenRequestHandler {

    private final CsrfTokenRequestHandler plain = new CsrfTokenRequestAttributeHandler();
    private final CsrfTokenRequestHandler xor = new XorCsrfTokenRequestAttributeHandler();

    @Override
    public void handle(HttpServletRequest request, HttpServletResponse response, Supplier<CsrfToken> csrfToken) {
        // BREACH protection for tokens rendered into responses.
        this.xor.handle(request, response, csrfToken);
        // Load the token now, so the XSRF-TOKEN cookie is written with the response. API calls
        // only: pages, scripts and images must not set cookies, or shared caches (CDNs, proxies)
        // would refuse them, or worse, hand one visitor's token to everyone. The same goes for the
        // two answers that are the same for everybody (WebConfig.FirstScreen). The site calls
        // GET /api/auth/csrf first whenever it needs the cookie and doesn't have it yet.
        String address = request.getRequestURI().substring(request.getContextPath().length());
        if (address.startsWith("/api/") && !address.equals("/api/catalog") && !address.equals("/api/features")) {
            csrfToken.get();
        }
    }

    @Override
    public String resolveCsrfTokenValue(HttpServletRequest request, CsrfToken csrfToken) {
        // The header carries the raw cookie value; anything else would be a masked token.
        String headerValue = request.getHeader(csrfToken.getHeaderName());
        return (StringUtils.hasText(headerValue) ? this.plain : this.xor).resolveCsrfTokenValue(request, csrfToken);
    }
}
