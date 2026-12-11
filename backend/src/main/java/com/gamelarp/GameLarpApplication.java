package com.gamelarp;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/** Serves the GameLarp React site, its game images and the reviews/contact API. */
@SpringBootApplication
public class GameLarpApplication {

    public static void main(String[] args) {
        SpringApplication.run(GameLarpApplication.class, args);
    }
}
