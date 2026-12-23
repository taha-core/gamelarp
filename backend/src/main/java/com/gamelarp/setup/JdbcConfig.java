package com.gamelarp.setup;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.convert.support.DefaultConversionService;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Dates in the database are UTC without saying so, and MySQL's driver hands them out as local
 * times. This lets JdbcClient turn them into the Instants that the records ask for.
 */
@Configuration
class JdbcConfig {
    // shortcut: changes Spring's shared converter, because JdbcClient.create() only takes one of its
    // own from Spring 7 on. Pass one there after upgrading.
    JdbcConfig() {
        var conversion = (DefaultConversionService) DefaultConversionService.getSharedInstance();
        conversion.addConverter(LocalDateTime.class, Instant.class, time -> time.toInstant(ZoneOffset.UTC));
        conversion.addConverter(Timestamp.class, Instant.class, time -> time.toLocalDateTime().toInstant(ZoneOffset.UTC));
    }

    /** Made here, so nobody can have one before the dates above are known. */
    @Bean
    JdbcClient jdbcClient(NamedParameterJdbcTemplate template) {
        return JdbcClient.create(template);
    }
}
