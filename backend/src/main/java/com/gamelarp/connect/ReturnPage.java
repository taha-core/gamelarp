package com.gamelarp.connect;

import com.gamelarp.connect.Connections.LoginPage;
import java.util.Locale;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** Where a provider sends the browser back to. Registered there, so logging in and connecting share it. */
@Component
class ReturnPage {
    private final String apiUrl;

    ReturnPage(@Value("${gamelarp.api-url}") String apiUrl) {
        this.apiUrl = apiUrl;
    }

    String of(Provider provider) {
        return apiUrl + "/api/connections/" + provider.name().toLowerCase(Locale.ROOT) + "/return";
    }

    LoginPage visit(Provider provider, Pending pending) {
        return new LoginPage(provider.loginPage(of(provider), pending.state(), pending.verifier()).toString());
    }
}
