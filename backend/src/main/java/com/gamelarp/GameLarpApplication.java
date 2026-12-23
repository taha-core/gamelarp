package com.gamelarp;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Serves the GameLarp React site, its game images and the reviews/contact API. */
@SpringBootApplication
@EnableScheduling
public class GameLarpApplication {

    public static void main(String[] args) {
        SpringApplication.run(GameLarpApplication.class, args);
    }
}
