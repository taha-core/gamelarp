package com.gamelarp.notice;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;

import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mail.MailSendException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

class MailerTest {
    private final JavaMailSender smtp = mock(JavaMailSender.class);
    private final Mailer mailer = new Mailer("smtp", "GameLarp <team@example.com>", Path.of("target"), smtp);

    @AfterEach
    void endRequest() {
        RequestContextHolder.resetRequestAttributes();
    }

    @Test
    void duringARequestTheEmailGoesOutBeforeTheAnswer() {
        List<Thread> senders = new CopyOnWriteArrayList<>();
        doAnswer(call -> senders.add(Thread.currentThread())).when(smtp).send(any(SimpleMailMessage.class));
        mailer.send("ada@example.com", "outside", "text");
        verify(smtp, timeout(5000)).send(any(SimpleMailMessage.class));
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(new MockHttpServletRequest()));
        mailer.send("ada@example.com", "ben@example.com", "inside", "text");
        assertThat(senders).hasSize(2).endsWith(Thread.currentThread()).doesNotHaveDuplicates();
    }

    @Test
    void aFailureNeverReachesThePlayerAndIsTriedAgain() {
        doThrow(new MailSendException("no")).when(smtp).send(any(SimpleMailMessage.class));
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(new MockHttpServletRequest()));
        mailer.send("ada@example.com", "hello", "text");
        verify(smtp, timeout(5000).times(2)).send(any(SimpleMailMessage.class));
    }

    @Test
    void whoHasNoAddressGetsNothing() {
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(new MockHttpServletRequest()));
        mailer.send(null, "hello", "text");
        verify(smtp, never()).send(any(SimpleMailMessage.class));
    }
}
