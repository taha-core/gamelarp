package com.gamelarp.web;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import java.util.Optional;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** Encrypts what the database has to give back later (AES-256-GCM with gamelarp.secret-key). */
@Component
public class Secrets {
    private static final int IV = 12;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final SecretKeySpec key;

    public Secrets(@Value("${gamelarp.secret-key}") String secret) throws GeneralSecurityException {
        if (!secret.isEmpty() && secret.length() < 32) {
            throw new IllegalArgumentException("gamelarp.secret-key (SECRET_KEY) needs at least 32 characters.");
        }
        key = secret.isEmpty() ? null : new SecretKeySpec(
                MessageDigest.getInstance("SHA-256").digest(secret.getBytes(StandardCharsets.UTF_8)), "AES");
    }

    /** False without a key: whatever needs one stays switched off. */
    public boolean available() {
        return key != null;
    }

    public String encrypt(String text) {
        byte[] iv = new byte[IV];
        RANDOM.nextBytes(iv);
        try {
            byte[] sealed = cipher(Cipher.ENCRYPT_MODE, iv).doFinal(text.getBytes(StandardCharsets.UTF_8));
            byte[] all = Arrays.copyOf(iv, IV + sealed.length);
            System.arraycopy(sealed, 0, all, IV, sealed.length);
            return Base64.getEncoder().encodeToString(all);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Empty when the text was encrypted with another key. */
    public Optional<String> decrypt(String text) {
        if (key == null || text == null) {
            return Optional.empty();
        }
        byte[] all = Base64.getDecoder().decode(text);
        try {
            byte[] open = cipher(Cipher.DECRYPT_MODE, Arrays.copyOf(all, IV)).doFinal(all, IV, all.length - IV);
            return Optional.of(new String(open, StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            return Optional.empty();
        }
    }

    private Cipher cipher(int mode, byte[] iv) throws GeneralSecurityException {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(mode, key, new GCMParameterSpec(128, iv));
        return cipher;
    }
}
