package com.gamelarp;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URI;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/**
 * A server that knows the made-up providers. One for all tests that need it: a second one would
 * run its timers on the same database.
 */
abstract class ProviderTestBase extends ApiTestBase {
    static final FakeProviders FAKE = start();

    private static FakeProviders start() {
        try {
            FakeProviders fake = new FakeProviders(0);
            // From the start: the server asks for these once a day, perhaps before the first test does.
            fake.dealIds.put("1145360", "id-hades");
            fake.dealIds.put("504230", "id-celeste");
            return fake;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    static Map<String, String> query(URI uri) {
        Map<String, String> fields = new LinkedHashMap<>();
        for (String part : uri.getRawQuery().split("&")) {
            String[] pair = part.split("=", 2);
            fields.put(java.net.URLDecoder.decode(pair[0], java.nio.charset.StandardCharsets.UTF_8), java.net.URLDecoder.decode(pair[1], java.nio.charset.StandardCharsets.UTF_8));
        }
        return fields;
    }

    /** What the provider adds to the return address after somebody logged in there. */
    static Map<String, String> answer(String provider, Map<String, String> asked) {
        if (!provider.equals("steam")) {
            return new LinkedHashMap<>(Map.of("code", "good-code", "state", asked.get("state")));
        }
        Map<String, String> answer = FAKE.steamAnswer(asked.get("openid.return_to"));
        answer.put("state", query(URI.create(asked.get("openid.return_to"))).get("state"));
        return answer;
    }

    @DynamicPropertySource
    static void providers(DynamicPropertyRegistry registry) {
        FAKE.configure((name, value) -> registry.add(name, () -> value));
    }
}
