package com.gamelarp.web;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Calls to other services: short timeouts, no redirects, and one exception for all that can go
 * wrong. Addresses can carry a key, so they are never part of a message or the log.
 */
@Component
public class Remote {
    /** DOWN: no answer or a server error. BUSY: too many requests. DENIED: a key or permission. ODD: anything else. */
    public enum Kind { DOWN, BUSY, DENIED, ODD }

    public static class Trouble extends RuntimeException {
        private final Kind kind;
        private final Duration wait;

        public Trouble(Kind kind, String message, Duration wait) {
            super(message);
            this.kind = kind;
            this.wait = wait;
        }

        public Kind kind() {
            return kind;
        }

        /** How long the service asked us to wait; null when it didn't say. */
        public Duration waitFor() {
            return wait;
        }

        /** Whether the same call can work later. */
        public boolean passing() {
            return kind == Kind.DOWN || kind == Kind.BUSY;
        }
    }

    private static final int MAX_BYTES = 12 * 1024 * 1024;

    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private final ObjectMapper mapper;
    private final Duration timeout;

    public Remote(ObjectMapper mapper, @Value("${gamelarp.remote-timeout}") Duration timeout) {
        this.mapper = mapper;
        this.timeout = timeout;
    }

    public JsonNode json(HttpRequest.Builder request) {
        try {
            return mapper.readTree(bytes(request.header("Accept", "application/json")));
        } catch (JsonProcessingException e) {
            throw new Trouble(Kind.ODD, "The answer couldn't be read.", null);
        } catch (IOException e) {
            throw new Trouble(Kind.DOWN, "The answer broke off.", null);
        }
    }

    public byte[] bytes(HttpRequest.Builder request) {
        HttpResponse<java.io.InputStream> response;
        byte[] body;
        try {
            response = client.send(request.timeout(timeout).build(), HttpResponse.BodyHandlers.ofInputStream());
            try (var in = response.body()) {
                body = in.readNBytes(MAX_BYTES + 1);
            }
        } catch (IOException e) {
            throw new Trouble(Kind.DOWN, "It didn't answer.", null);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new Trouble(Kind.DOWN, "It didn't answer.", null);
        }
        int status = response.statusCode();
        if (status == 429) {
            Duration wait = response.headers().firstValue("Retry-After").filter(text -> text.matches("\\d{1,6}"))
                    .map(text -> Duration.ofSeconds(Long.parseLong(text))).orElse(null);
            throw new Trouble(Kind.BUSY, "It asked us to slow down.", wait);
        }
        if (status == 401 || status == 403) {
            throw new Trouble(Kind.DENIED, "It refused the request.", null);
        }
        if (status >= 500) {
            throw new Trouble(Kind.DOWN, "It has trouble at the moment.", null);
        }
        if (status != 200 || body.length > MAX_BYTES) {
            throw new Trouble(Kind.ODD, "It gave an unexpected answer.", null);
        }
        return body;
    }

    public static HttpRequest.Builder get(String url, Map<String, String> query) {
        return HttpRequest.newBuilder(URI.create(query.isEmpty() ? url : url + "?" + form(query))).GET();
    }

    public static HttpRequest.Builder post(String url, Map<String, String> fields) {
        return HttpRequest.newBuilder(URI.create(url)).header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(form(fields)));
    }

    public static String form(Map<String, String> fields) {
        return fields.entrySet().stream().map(field -> encode(field.getKey()) + "=" + encode(field.getValue())).collect(Collectors.joining("&"));
    }

    private static String encode(String text) {
        return URLEncoder.encode(text, StandardCharsets.UTF_8);
    }
}
