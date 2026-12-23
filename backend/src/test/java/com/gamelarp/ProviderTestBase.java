package com.gamelarp;

import java.io.IOException;
import java.io.UncheckedIOException;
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

    @DynamicPropertySource
    static void providers(DynamicPropertyRegistry registry) {
        FAKE.configure((name, value) -> registry.add(name, () -> value));
    }
}
