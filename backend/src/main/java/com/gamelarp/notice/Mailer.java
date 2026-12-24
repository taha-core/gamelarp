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
import org.springframework.web.context.request.RequestContextHolder;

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
        send(to, null, subject, text);
    }

    /** With another address that gets the answers. */
    public void send(String to, String replyTo, String subject, String text) {
        if (to == null) {
            return; // A player without an email: they log in with Steam or Discord.
        }
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    sendNow(to, replyTo, subject, text);
                }
            });
        } else {
            sendNow(to, replyTo, subject, text);
        }
    }

    /**
     * For an answer that must not show whether an email was sent: gives one time to go out, and
     * takes just as long when there is none.
     */
    public void giveTime() {
        if (mode.equals("smtp")) {
            pause(4);
        }
    }

    private void sendNow(String to, String replyTo, String subject, String text) {
        if (mode.equals("folder")) {
            write(to, subject, text);
        } else if (mode.equals("smtp")) {
            SimpleMailMessage message = new SimpleMailMessage();
            message.setFrom(from);
            message.setTo(to);
            message.setReplyTo(replyTo);
            message.setSubject(subject);
            message.setText(text);
            // Vercel may stop the server as soon as it has answered, so during a request the email goes first.
            if (RequestContextHolder.getRequestAttributes() == null || !deliver(message)) {
                // shortcut: an email still waiting is lost when the server stops, use a table when that matters.
                Thread.startVirtualThread(() -> keepTrying(message));
            }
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

    private void keepTrying(SimpleMailMessage message) {
        for (int wait : new int[] {0, 20, 40}) {
            if (!pause(wait) || deliver(message)) {
                return;
            }
        }
    }

    private boolean deliver(SimpleMailMessage message) {
        try {
            smtp.send(message);
            return true;
        } catch (MailException e) {
            // Without the address and the text: links in it are secrets.
            log.warn("Email \"{}\" was not sent: {}", message.getSubject(), e.getClass().getSimpleName());
            return false;
        }
    }

    private static boolean pause(int seconds) {
        try {
            Thread.sleep(seconds * 1000L);
            return true;
        } catch (InterruptedException stop) {
            return false;
        }
    }
}
