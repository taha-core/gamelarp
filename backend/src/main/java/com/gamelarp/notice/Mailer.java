package com.gamelarp.notice;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Sends plain-text emails, or doesn't: gamelarp.mail.mode is off, folder (each email becomes a file,
 * for development and tests) or smtp. Never throws; what a player did must not fail over an email.
 */
@Component
public class Mailer {
    private static final Logger log = LoggerFactory.getLogger(Mailer.class);

    private final String mode;
    private final String from;
    private final Path folder;
    private final JavaMailSender smtp;

    public Mailer(@Value("${gamelarp.mail.mode}") String mode, @Value("${gamelarp.mail.from}") String from,
                  @Value("${gamelarp.data-dir}") Path dataDir, JavaMailSender smtp) {
        if (!Set.of("off", "folder", "smtp").contains(mode)) {
            throw new IllegalArgumentException("gamelarp.mail.mode (MAIL_MODE) must be off, folder or smtp.");
        }
        this.mode = mode;
        this.from = from;
        this.folder = dataDir.resolve("mail").toAbsolutePath();
        this.smtp = smtp;
        if (mode.equals("folder")) {
            log.info("Emails are not sent. They are written to {}", folder);
        }
    }

    public boolean on() {
        return !mode.equals("off");
    }

    /** Inside a transaction it waits for the commit: before that a link in it doesn't work, and nothing is certain. */
    public void send(String to, String subject, String text) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    sendNow(to, subject, text);
                }
            });
        } else {
            sendNow(to, subject, text);
        }
    }

    private void sendNow(String to, String subject, String text) {
        if (mode.equals("folder")) {
            write(to, subject, text);
        } else if (mode.equals("smtp")) {
            // shortcut: an email still waiting is lost when the server stops, use a table when that matters.
            Thread.startVirtualThread(() -> deliver(to, subject, text));
        }
    }

    private void write(String to, String subject, String text) {
        try {
            Files.createDirectories(folder);
            Files.writeString(Files.createTempFile(folder, System.currentTimeMillis() + "-", ".txt"),
                    "To: %s\nSubject: %s\n\n%s\n".formatted(to, subject, text));
        } catch (IOException e) {
            log.warn("Could not write an email to {}: {}", folder, e.toString());
        }
    }

    private void deliver(String to, String subject, String text) {
        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(from);
        message.setTo(to);
        message.setSubject(subject);
        message.setText(text);
        for (int attempt = 1; attempt <= 3; attempt++) {
            try {
                smtp.send(message);
                return;
            } catch (MailException e) {
                // Without the address and the text: links in it are secrets.
                log.warn("Email \"{}\" failed on try {}: {}", subject, attempt, e.getClass().getSimpleName());
                try {
                    Thread.sleep(attempt * 20_000L);
                } catch (InterruptedException stop) {
                    return;
                }
            }
        }
    }
}
