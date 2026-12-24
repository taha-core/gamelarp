package com.gamelarp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import com.eatthepath.otp.TimeBasedOneTimePasswordGenerator;
import com.fasterxml.jackson.databind.JsonNode;
import com.gamelarp.account.SettingsController;
import com.gamelarp.notice.Notifier;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.Comparator;
import java.util.regex.Pattern;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Passwords, emails, two-factor login, settings, notifications, export and leaving. */
class AccountTest extends ApiTestBase {
    @Autowired Notifier notifier;
    @Value("${gamelarp.data-dir}") Path dataDir;
    private static final String NEW_PASSWORD = "Another-Horse-2";

    @BeforeEach
    void emptyMailbox() throws Exception {
        Path mail = dataDir.resolve("mail");
        if (Files.exists(mail)) {
            try (var files = Files.list(mail)) {
                for (Path file : files.toList()) {
                    Files.delete(file);
                }
            }
        }
    }

    /** The newest email to an address, waiting a moment for it. */
    private String mail(String to, String subject) throws Exception {
        for (int i = 0; i < 100; i++) {
            try (var files = Files.exists(dataDir.resolve("mail")) ? Files.list(dataDir.resolve("mail")) : java.util.stream.Stream.<Path>empty()) {
                for (Path file : files.sorted(Comparator.reverseOrder()).toList()) {
                    String text = Files.readString(file);
                    if (text.startsWith("To: " + to + "\nSubject: " + subject) && text.endsWith("\n")) {
                        return text;
                    }
                }
            }
            Thread.sleep(50);
        }
        return "";
    }

    private static String token(String mail) {
        var found = Pattern.compile("token=([\\w-]+)").matcher(mail);
        assertThat(found.find()).as("a link in: %s", mail).isTrue();
        return found.group(1);
    }

    private record Login(int status, JsonNode json, Cookie session) {}

    private Login login(String email, String password, String code) throws Exception {
        var request = MockMvcRequestBuilders.post("/api/auth/login").with(csrf()).param("email", email).param("password", password);
        if (code != null) {
            request.param("code", code);
        }
        var result = mvc.perform(request).andReturn();
        String body = result.getResponse().getContentAsString(StandardCharsets.UTF_8);
        return new Login(result.getResponse().getStatus(), mapper.readTree(body), result.getResponse().getCookie("SESSION"));
    }

    private int withSession(Cookie session, String path) throws Exception {
        return mvc.perform(MockMvcRequestBuilders.get(path).cookie(session)).andReturn().getResponse().getStatus();
    }

    private Answer send(Cookie session, String path, String json) throws Exception {
        var response = mvc.perform(MockMvcRequestBuilders.post(path).cookie(session).with(csrf())
                .contentType("application/json").content(json)).andReturn().getResponse();
        String body = response.getContentAsString(StandardCharsets.UTF_8);
        return new Answer(response.getStatus(), body.isEmpty() ? mapper.nullNode() : mapper.readTree(body));
    }

    @Test
    void aResetLinkWorksOnceAndLogsOutEverywhere() throws Exception {
        track(ada, "hades", "CURRENTLY_PLAYING", 40);
        Cookie old = login("ada@example.com", PASSWORD, null).session();
        assertThat(withSession(old, "/api/library")).isEqualTo(200);

        String known = post(null, "/api/auth/forgot", "{\"email\": \"ADA@example.com\"}").is(200).message();
        String unknown = post(null, "/api/auth/forgot", "{\"email\": \"nobody@example.com\"}").is(200).message();
        assertThat(known).isEqualTo(unknown);
        String token = token(mail("ada@example.com", "Reset"));
        assertThat(db.sql("SELECT COUNT(*) FROM account_tokens WHERE token_hash = ?").param(token).query(Integer.class).single()).isZero();

        String body = "{\"token\": \"%s\", \"password\": \"%s\", \"confirmPassword\": \"%s\"}";
        post(null, "/api/auth/reset", body.formatted(token, "weak", "weak")).is(400);
        post(null, "/api/auth/reset", body.formatted(token, NEW_PASSWORD, NEW_PASSWORD)).is(200);
        post(null, "/api/auth/reset", body.formatted(token, PASSWORD, PASSWORD)).is(410);
        assertThat(withSession(old, "/api/library")).isEqualTo(401);
        assertThat(login("ada@example.com", PASSWORD, null).status()).isEqualTo(401);
        Login fresh = login("ada@example.com", NEW_PASSWORD, null);
        assertThat(fresh.status()).isEqualTo(200);
        assertThat(withSession(fresh.session(), "/api/library")).isEqualTo(200);

        post(null, "/api/auth/forgot", "{\"email\": \"ben@example.com\"}").is(200);
        String late = token(mail("ben@example.com", "Reset"));
        db.sql("UPDATE account_tokens SET expires_at = TIMESTAMP '2020-01-01 00:00:00'").update();
        post(null, "/api/auth/reset", body.formatted(late, NEW_PASSWORD, NEW_PASSWORD)).is(410);
        assertThat(login("ben@example.com", PASSWORD, null).status()).isEqualTo(200);
    }

    @Test
    void theOldAddressWorksUntilTheNewOneIsConfirmed() throws Exception {
        post(ada, "/api/me/account/email", "{\"password\": \"wrong\", \"email\": \"ada@new.example\"}").is(403);
        post(ada, "/api/me/account/email", "{\"password\": \"%s\", \"email\": \"ben@example.com\"}".formatted(PASSWORD)).is(409);
        assertThat(post(ada, "/api/me/account/email", "{\"password\": \"%s\", \"email\": \"Ada@New.example\"}".formatted(PASSWORD)).is(200)
                .at("/pendingEmail").asText()).isEqualTo("ada@new.example");
        assertThat(login("ada@example.com", PASSWORD, null).status()).isEqualTo(200);
        assertThat(login("ada@new.example", PASSWORD, null).status()).isEqualTo(401);
        String token = token(mail("ada@new.example", "Confirm"));
        post(null, "/api/auth/verify", "{\"token\": \"%s\"}".formatted(token)).is(200);
        post(null, "/api/auth/verify", "{\"token\": \"%s\"}".formatted(token)).is(410);
        assertThat(login("ada@example.com", PASSWORD, null).status()).isEqualTo(401);
        assertThat(login("ada@new.example", PASSWORD, null).status()).isEqualTo(200);
        assertThat(mail("ada@example.com", "Your GameLarp email was changed")).isNotEmpty();
        assertThat(get(ada, "/api/me/account").is(200).at("/user/emailVerified").asBoolean()).isTrue();
    }

    @Test
    void usernamesChangeAndOldOnesStayReserved() throws Exception {
        String change = "{\"password\": \"" + PASSWORD + "\", \"username\": \"%s\"}";
        put(ada, "/api/me/account/username", change.formatted("no spaces")).is(400);
        put(ada, "/api/me/account/username", change.formatted("BEN")).is(409);
        assertThat(put(ada, "/api/me/account/username", change.formatted("ada_l")).is(200).at("/user/username").asText()).isEqualTo("ada_l");
        put(ben, "/api/me/account/username", change.formatted("Ada")).is(409);
        put(ada, "/api/me/account/username", change.formatted("Ada")).is(200);
        assertThat(db.sql("SELECT username FROM username_history").query(String.class).list()).containsExactly("ada_l");
    }

    @Test
    void twoFactorLoginNeedsAFreshCodeAndRecoveryCodesWorkOnce() throws Exception {
        Cookie session = login("ada@example.com", PASSWORD, null).session();
        send(session, "/api/me/account/two-factor/start", "{\"password\": \"nope\"}").is(403);
        String typed = send(session, "/api/me/account/two-factor/start", "{\"password\": \"%s\"}".formatted(PASSWORD)).is(200).at("/secret").asText();
        // Until the first code nothing has changed.
        assertThat(login("ada@example.com", PASSWORD, null).status()).isEqualTo(200);
        send(session, "/api/me/account/two-factor/confirm", "{\"code\": \"000\"}").is(400);
        String first = code(typed, 0);
        JsonNode codes = send(session, "/api/me/account/two-factor/confirm", "{\"code\": \"%s\"}".formatted(first)).is(200).at("/recoveryCodes");
        assertThat(codes).hasSize(10);
        assertThat(db.sql("SELECT totp_secret FROM users WHERE username = 'ada'").query(String.class).single()).doesNotContain(typed);

        Login asked = login("ada@example.com", PASSWORD, null);
        assertThat(asked.status()).isEqualTo(401);
        assertThat(asked.json().path("twoFactorRequired").asBoolean()).isTrue();
        assertThat(login("ada@example.com", "wrong", null).json().has("twoFactorRequired")).isFalse();
        assertThat(login("ada@example.com", PASSWORD, first).status()).as("the same code again").isEqualTo(401);
        assertThat(login("ada@example.com", PASSWORD, code(typed, 1)).status()).isEqualTo(200);

        String recovery = codes.get(0).asText();
        assertThat(login("ada@example.com", PASSWORD, recovery.toUpperCase()).status()).isEqualTo(200);
        assertThat(login("ada@example.com", PASSWORD, recovery).status()).isEqualTo(401);
        send(session, "/api/me/account/two-factor/disable", "{\"password\": \"%s\"}".formatted(PASSWORD)).is(403);
        send(session, "/api/me/account/two-factor/disable", "{\"password\": \"%s\", \"code\": \"%s\"}".formatted(PASSWORD, codes.get(1).asText())).is(200);
        assertThat(login("ada@example.com", PASSWORD, null).status()).isEqualTo(200);
    }

    private static String code(String base32, int stepsAhead) throws Exception {
        StringBuilder bits = new StringBuilder();
        for (char c : base32.toCharArray()) {
            bits.append(String.format("%5s", Integer.toBinaryString("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c))).replace(' ', '0'));
        }
        byte[] key = new byte[20];
        for (int i = 0; i < 20; i++) {
            key[i] = (byte) Integer.parseInt(bits.substring(i * 8, i * 8 + 8), 2);
        }
        return new TimeBasedOneTimePasswordGenerator().generateOneTimePasswordString(new SecretKeySpec(key, "RAW"), Instant.now().plusSeconds(30L * stepsAhead));
    }

    @Test
    void changingThePasswordKeepsOnlyThisBrowserLoggedIn() throws Exception {
        Cookie here = login("ada@example.com", PASSWORD, null).session();
        Cookie elsewhere = login("ada@example.com", PASSWORD, null).session();
        String change = "{\"current\": \"%s\", \"password\": \"%s\", \"confirmPassword\": \"%s\"}".formatted(PASSWORD, NEW_PASSWORD, NEW_PASSWORD);
        var changed = mvc.perform(MockMvcRequestBuilders.post("/api/me/account/password").cookie(here).with(csrf())
                .contentType("application/json").content(change)).andReturn().getResponse();
        assertThat(changed.getStatus()).isEqualTo(200);
        assertThat(withSession(here, "/api/library")).as("the number from before the change").isEqualTo(401);
        here = changed.getCookie("SESSION");
        assertThat(withSession(here, "/api/library")).isEqualTo(200);
        assertThat(withSession(elsewhere, "/api/library")).isEqualTo(401);
        send(here, "/api/me/account/password", change).is(403);
    }

    @Test
    void aLoginIsInTheDatabaseAndOneNobodyCanReadIsJustLoggedOut() throws Exception {
        db.sql("DELETE FROM spring_session").update();
        Cookie session = login("ada@example.com", PASSWORD, null).session();
        assertThat(db.sql("SELECT principal_name FROM spring_session").query(String.class).list()).containsExactly("ada@example.com");
        assertThat(session.isHttpOnly()).isTrue();
        db.sql("UPDATE spring_session SET last_access_time = last_access_time - 60000").update();
        long before = lastSeen();
        assertThat(withSession(session, "/images/hades/cover.jpg")).isEqualTo(200);
        assertThat(lastSeen()).as("a picture doesn't look the login up").isEqualTo(before);
        assertThat(withSession(session, "/api/library")).isEqualTo(200);
        assertThat(lastSeen()).isGreaterThan(before);
        db.sql("UPDATE spring_session_attributes SET attribute_bytes = ?").param(new byte[] {1, 2, 3}).update();
        assertThat(withSession(session, "/api/library")).isEqualTo(401);
    }

    private long lastSeen() {
        return db.sql("SELECT last_access_time FROM spring_session").query(Long.class).single();
    }

    @Test
    void tenWrongPasswordsAreEnough() throws Exception {
        register("carl");
        for (int i = 0; i < 10; i++) {
            assertThat(login("carl@example.com", "wrong", null).status()).isEqualTo(401);
        }
        assertThat(login("carl@example.com", PASSWORD, null).status()).isEqualTo(429);
        assertThat(login("ada@example.com", PASSWORD, null).status()).isEqualTo(200);
    }

    @Test
    void settingsStartPrivateAndTakeOnlyListedValues() throws Exception {
        JsonNode settings = get(ada, "/api/me/settings").is(200).json();
        assertThat(settings.path("profileVisibility").asText()).isEqualTo("PRIVATE");
        assertThat(settings.path("theme").isNull()).isTrue();
        patch(ada, "/api/me/settings", "{\"theme\": \"light\", \"timezone\": \"Asia/Karachi\", \"region\": \"PK\", \"currency\": \"PKR\", \"mutedCategories\": [\"DEALS\"]}").is(200);
        for (String bad : new String[] {"{\"theme\": \"pink\"}", "{\"timezone\": \"Mars/Base\"}", "{\"region\": \"XX\"}", "{\"currency\": \"GOLD\"}",
                "{\"mutedCategories\": [\"ACCOUNT\"]}", "{\"role\": \"ADMIN\"}"}) {
            patch(ada, "/api/me/settings", bad).is(400);
        }
        for (String look : SettingsController.LOOKS) {
            assertThat(patch(ada, "/api/me/settings", "{\"theme\": \"" + look + "\"}").is(200).json().path("theme").asText()).isEqualTo(look);
        }
        settings = patch(ada, "/api/me/settings", "{\"theme\": null}").is(200).json();
        assertThat(settings.path("theme").isNull()).isTrue();
        assertThat(settings.path("currency").asText()).isEqualTo("PKR");
        assertThat(get(ben, "/api/me/settings").json().path("currency").isNull()).isTrue();
    }

    @Test
    void notificationsComeOnceAndRespectTheSwitches() throws Exception {
        assertThat(notifier.send(id(ada), Notifier.SOCIAL, "friend:1", "Ben wants to be friends", "/community")).isTrue();
        assertThat(notifier.send(id(ada), Notifier.SOCIAL, "friend:1", "Ben wants to be friends", "/community")).isFalse();
        patch(ada, "/api/me/settings", "{\"mutedCategories\": [\"DEALS\"]}").is(200);
        assertThat(notifier.send(id(ada), Notifier.DEALS, "deal:1", "Hades is cheaper", "/games/hades")).isFalse();
        assertThat(get(ada, "/api/me/notifications").is(200).at("/unread").asInt()).isEqualTo(1);
        assertThat(get(ben, "/api/me/notifications").at("/items")).isEmpty();
        long id = get(ada, "/api/me/notifications").at("/items/0/id").asLong();
        assertThat(post(ben, "/api/me/notifications/read?id=" + id, null).is(200).at("/unread").asInt()).isZero();
        assertThat(get(ada, "/api/me/notifications").at("/unread").asInt()).isEqualTo(1);
        assertThat(post(ada, "/api/me/notifications/read", null).is(200).at("/unread").asInt()).isZero();
    }

    @Test
    void contactMessagesReachTheTeam() throws Exception {
        post(null, "/api/contact", "{\"name\": \"Zed\\nBcc: x\", \"email\": \"zed@example.com\", \"message\": \"The search is broken\"}").is(201);
        assertThat(mail("gamelarpteam@gmail.com", "GameLarp message from Zed Bcc: x\n")).contains("The search is broken", "zed@example.com");
    }

    @Test
    void withoutKeysNothingPretendsToWork() throws Exception {
        for (JsonNode one : get(ada, "/api/me/connections").is(200).json()) {
            assertThat(one.path("configured").asBoolean()).isFalse();
            // Steam's login page needs no key; reading games does.
            boolean steam = one.path("provider").asText().equals("STEAM");
            assertThat(one.path("logsIn").asBoolean()).isEqualTo(steam);
            post(ada, "/api/me/connections/" + one.path("provider").asText().toLowerCase() + "/start", "{\"password\": \"" + PASSWORD + "\"}").is(steam ? 200 : 409);
        }
        assertThat(get(null, "/api/auth/with").is(200).json().toString()).isEqualTo("[\"STEAM\"]");
        post(null, "/api/auth/with/discord/start", "{}").is(409);
        assertThat(get(null, "/api/prices").is(200).at("/state").asText()).isEqualTo("OFF");
        assertThat(get(null, "/api/prices/hades").is(200).at("/offers")).isEmpty();
    }

    @Test
    void theExportHasEverythingButSecrets() throws Exception {
        track(ada, "hades", "COMPLETED", 40);
        track(ben, "celeste", "COMPLETED", 3);
        JsonNode file = get(ada, "/api/me/account/export").is(200).json();
        assertThat(file.at("/library")).hasSize(1);
        assertThat(file.toString()).contains("ada@example.com", "hades").doesNotContain("celeste", "bcrypt", "password_hash", "totp_secret", "ben@");
    }

    @Test
    void deletingAnAccountAsksTwiceAndLeavesOthersAlone() throws Exception {
        track(ada, "hades", "COMPLETED", 40);
        track(ben, "hades", "COMPLETED", 4);
        db.sql("INSERT INTO reviews (game_slug, author_name, rating, vibe, body, user_id) VALUES ('hades', 'ada', 5, '🔥 Peak', 'Written while logged in, about Hades.', ?)").param(id(ada)).update();
        db.sql("INSERT INTO reviews (game_slug, author_name, rating, vibe, body) VALUES ('hades', 'ada', 5, '🔥 Peak', 'A guest who also calls themselves ada.')").update();
        String goodbye = "{\"password\": \"%s\", \"username\": \"%s\", \"keepPosts\": true}";
        Cookie session = login("ada@example.com", PASSWORD, null).session();
        send(session, "/api/me/account/delete", goodbye.formatted("wrong", "ada")).is(403);
        send(session, "/api/me/account/delete", goodbye.formatted(PASSWORD, "Ada")).is(400);
        send(session, "/api/me/account/delete", goodbye.formatted(PASSWORD, "ada")).is(204);
        get(ada, "/api/library").is(401);
        assertThat(login("ada@example.com", PASSWORD, null).status()).isEqualTo(401);
        assertThat(db.sql("SELECT author_name FROM reviews ORDER BY id").query(String.class).list()).containsExactly("Deleted player", "ada");
        assertThat(get(ben, "/api/library").is(200).json()).hasSize(1);
        assertThat(db.sql("SELECT COUNT(*) FROM library_entries").query(Integer.class).single()).isEqualTo(1);

        db.sql("UPDATE users SET role = 'ADMIN' WHERE username = 'ben'").update();
        post(ben, "/api/me/account/delete", goodbye.formatted(PASSWORD, "ben")).is(409);
    }

    @Test
    void suspendedPlayersAreOutAtOnceAndToldWhyOnlyWithTheirPassword() throws Exception {
        Cookie session = login("ada@example.com", PASSWORD, null).session();
        db.sql("UPDATE users SET suspended_at = CURRENT_TIMESTAMP(6), suspended_reason = 'Spam' WHERE username = 'ada'").update();
        assertThat(withSession(session, "/api/library")).isEqualTo(401);
        assertThat(login("ada@example.com", PASSWORD, null).json().path("message").asText()).contains("Spam");
        assertThat(login("ada@example.com", "wrong", null).json().path("message").asText()).doesNotContain("Spam");
        get(ben, "/api/staff/reports").is(403);
    }
}
