package com.gamelarp;

import java.util.Map;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Serves the GameLarp React site, its game images and the reviews/contact API. */
@SpringBootApplication
@EnableScheduling
public class GameLarpApplication {

    public static void main(String[] args) {
        SpringApplication site = new SpringApplication(GameLarpApplication.class);
        // Vercel tells the site its address, without the https. SITE_URL still wins.
        String vercel = System.getenv("VERCEL_PROJECT_PRODUCTION_URL");
        if (vercel != null && !vercel.isBlank()) {
            site.setDefaultProperties(Map.of("SITE_URL", "https://" + vercel));
        }
        site.run(args);
    }
}
