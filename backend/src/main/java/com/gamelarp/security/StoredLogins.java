package com.gamelarp.security;

import java.util.List;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.boot.web.servlet.AbstractFilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.convert.ConversionService;
import org.springframework.core.convert.support.GenericConversionService;
import org.springframework.core.serializer.support.DeserializingConverter;
import org.springframework.core.serializer.support.SerializationFailedException;
import org.springframework.core.serializer.support.SerializingConverter;

/** How Spring Session writes a login to the database (V9__logins.sql) and reads it back. */
@Configuration
class StoredLogins {

    /** Spring Session looks for this name. */
    @Bean
    ConversionService springSessionConversionService() {
        DeserializingConverter reader = new DeserializingConverter(getClass().getClassLoader());
        GenericConversionService service = new GenericConversionService();
        service.addConverter(Object.class, byte[].class, new SerializingConverter());
        service.addConverter(byte[].class, Object.class, bytes -> {
            try {
                return reader.convert(bytes);
            } catch (SerializationFailedException e) {
                // Written by another version of the server: that player logs in again.
                return null;
            }
        });
        return service;
    }

    /**
     * Only the API knows logins. For anything else Spring MVC would look one up as well, and a page has
     * more than a hundred pictures. Spring Boot has no setting for it.
     */
    @Bean
    static BeanPostProcessor loginsOnlyForTheApi() {
        return new BeanPostProcessor() {
            @Override
            public Object postProcessAfterInitialization(Object bean, String name) {
                if (name.equals("sessionRepositoryFilterRegistration")) {
                    ((AbstractFilterRegistrationBean<?>) bean).setUrlPatterns(List.of("/api/*"));
                }
                return bean;
            }
        };
    }
}
