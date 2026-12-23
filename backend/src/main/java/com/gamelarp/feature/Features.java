package com.gamelarp.feature;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.Map;
import java.util.TreeMap;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * The switches in application.properties (gamelarp.features.*). The site asks for them once and
 * leaves out what is off; the server refuses calls to it as well.
 */
@RestController
@RequestMapping("/api/features")
@ConfigurationProperties("gamelarp")
public class Features implements HandlerInterceptor {
    private final Map<String, Boolean> features = new TreeMap<>();

    /** Filled in by Spring from gamelarp.features.*. */
    public Map<String, Boolean> getFeatures() {
        return features;
    }

    @GetMapping
    public Map<String, Boolean> list() {
        return features;
    }

    public boolean on(String name) {
        return features.getOrDefault(name, false);
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (handler instanceof HandlerMethod method) {
            Feature own = method.getMethodAnnotation(Feature.class);
            Feature feature = own != null ? own : method.getBeanType().getAnnotation(Feature.class);
            if (feature != null && !on(feature.value())) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "This part of GameLarp is switched off.");
            }
        }
        return true;
    }
}
