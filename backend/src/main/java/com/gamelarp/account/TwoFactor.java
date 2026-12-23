package com.gamelarp.account;

import com.eatthepath.otp.TimeBasedOneTimePasswordGenerator;
import com.gamelarp.web.Secrets;
import com.gamelarp.web.Tokens;
import io.nayuki.qrcodegen.QrCode;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.InvalidKeyException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.OptionalLong;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Codes from an authenticator app (RFC 6238), and the recovery codes for when the phone is gone. */
@Component
public class TwoFactor {
    private static final TimeBasedOneTimePasswordGenerator TOTP = new TimeBasedOneTimePasswordGenerator();
    private static final String BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    private static final int RECOVERY_CODES = 10;
    private static final SecureRandom RANDOM = new SecureRandom();

    /** What the authenticator app needs: the secret to type, or a QR code as an SVG path. */
    public record Setup(String secret, int qrSize, String qrPath) {}

    private final JdbcClient db;
    private final Secrets secrets;

    public TwoFactor(JdbcClient db, Secrets secrets) {
        this.db = db;
        this.secrets = secrets;
    }

    /** Needs gamelarp.secret-key, because the secret has to be stored encrypted. */
    public boolean available() {
        return secrets.available();
    }

    static String newSecret() {
        byte[] bytes = new byte[20];
        RANDOM.nextBytes(bytes);
        return HexFormat.of().formatHex(bytes);
    }

    static Setup setup(String secret, String email) {
        String typed = base32(HexFormat.of().parseHex(secret));
        QrCode qr = QrCode.encodeText("otpauth://totp/GameLarp:" + URLEncoder.encode(email, StandardCharsets.UTF_8)
                + "?secret=" + typed + "&issuer=GameLarp", QrCode.Ecc.MEDIUM);
        StringBuilder path = new StringBuilder();
        for (int y = 0; y < qr.size; y++) {
            for (int x = 0; x < qr.size; x++) {
                if (qr.getModule(x, y)) {
                    path.append('M').append(x).append(' ').append(y).append("h1v1h-1z");
                }
            }
        }
        return new Setup(typed, qr.size, path.toString());
    }

    /** Which half-minute the code belongs to, if it is right now, or was or will be a moment away. */
    static OptionalLong stepOf(String secret, String code, Instant now) {
        long step = now.getEpochSecond() / 30;
        for (long near = step - 1; near <= step + 1; near++) {
            try {
                if (TOTP.generateOneTimePasswordString(new SecretKeySpec(HexFormat.of().parseHex(secret), "RAW"),
                        Instant.ofEpochSecond(near * 30)).equals(code)) {
                    return OptionalLong.of(near);
                }
            } catch (InvalidKeyException e) {
                throw new IllegalStateException(e);
            }
        }
        return OptionalLong.empty();
    }

    @Transactional
    public List<String> enable(long userId, String secret, long step) {
        db.sql("UPDATE users SET totp_secret = ?, totp_enabled_at = CURRENT_TIMESTAMP(6), totp_last_step = ? WHERE id = ?")
                .params(secrets.encrypt(secret), step, userId).update();
        return newRecoveryCodes(userId);
    }

    @Transactional
    public void disable(long userId) {
        db.sql("UPDATE users SET totp_secret = NULL, totp_enabled_at = NULL, totp_last_step = NULL WHERE id = ?").param(userId).update();
        db.sql("DELETE FROM recovery_codes WHERE user_id = ?").param(userId).update();
    }

    /** Replaces the old ones. They are shown this once; the database keeps hashes. */
    @Transactional
    public List<String> newRecoveryCodes(long userId) {
        db.sql("DELETE FROM recovery_codes WHERE user_id = ?").param(userId).update();
        List<String> codes = new ArrayList<>();
        for (int i = 0; i < RECOVERY_CODES; i++) {
            byte[] bytes = new byte[10];
            RANDOM.nextBytes(bytes);
            String code = base32(bytes).toLowerCase(Locale.ROOT);
            codes.add(code.substring(0, 4) + "-" + code.substring(4, 8) + "-" + code.substring(8, 12) + "-" + code.substring(12));
            db.sql("INSERT INTO recovery_codes (user_id, code_hash) VALUES (?, ?)").params(userId, Tokens.hash(code)).update();
        }
        return codes;
    }

    public int recoveryCodesLeft(long userId) {
        return db.sql("SELECT COUNT(*) FROM recovery_codes WHERE user_id = ? AND used_at IS NULL").param(userId).query(Integer.class).single();
    }

    /** Uses up a code from the app or a recovery code. The same code never works twice. */
    @Transactional
    public boolean use(long userId, String code) {
        String typed = code == null ? "" : code.replaceAll("[\\s-]", "").toLowerCase(Locale.ROOT);
        if (typed.matches("\\d{6}")) {
            String stored = db.sql("SELECT totp_secret FROM users WHERE id = ? AND totp_enabled_at IS NOT NULL").param(userId)
                    .query(String.class).optional().orElse(null);
            OptionalLong step = secrets.decrypt(stored).map(secret -> stepOf(secret, typed, Instant.now())).orElse(OptionalLong.empty());
            return step.isPresent() && db.sql("UPDATE users SET totp_last_step = :step WHERE id = :id AND (totp_last_step IS NULL OR totp_last_step < :step)")
                    .param("step", step.getAsLong()).param("id", userId).update() == 1;
        }
        return typed.length() == 16 && db.sql("UPDATE recovery_codes SET used_at = CURRENT_TIMESTAMP(6) WHERE user_id = ? AND code_hash = ? AND used_at IS NULL")
                .params(userId, Tokens.hash(typed)).update() == 1;
    }

    private static String base32(byte[] bytes) {
        StringBuilder text = new StringBuilder();
        int buffer = 0;
        int bits = 0;
        for (byte b : bytes) {
            buffer = buffer << 8 | b & 0xff;
            for (bits += 8; bits >= 5; bits -= 5) {
                text.append(BASE32.charAt(buffer >> bits - 5 & 31));
            }
            buffer &= (1 << bits) - 1;
        }
        return text.toString();
    }
}
