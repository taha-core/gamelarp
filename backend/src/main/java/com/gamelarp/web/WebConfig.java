package com.gamelarp.web;

import com.gamelarp.feature.Features;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Duration;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.EncodedResourceResolver;
import org.springframework.web.servlet.resource.PathResourceResolver;

/**
 * Serves the React site that `npm run build` writes to src/main/resources/static, and the game
 * images in src/main/resources/public/images.
 */
@Configuration
public class WebConfig implements WebMvcConfigurer {

    private final Features features;

    public WebConfig(Features features) {
        this.features = features;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(features).addPathPatterns("/api/**");
        registry.addInterceptor(new FirstScreen()).addPathPatterns("/**")
                .excludePathPatterns("/api/**", "/assets/**", "/images/**", "/media/**", "/error");
        registry.addInterceptor(new FirstScreen()).addPathPatterns("/api/catalog", "/api/features");
    }

    /**
     * Everything a visitor needs before the site can show something. Browsers ask for it again every
     * time, because it keeps its name when the site changes. Vercel may answer them with its last copy
     * and then fetch a new one, so nobody waits for a server that was asleep. It throws the copies away
     * with every deployment. None of it may differ between visitors or set a cookie.
     */
    static class FirstScreen implements HandlerInterceptor {
        @Override
        public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
            response.setHeader("Cache-Control", "max-age=0, must-revalidate");
            response.setHeader("Vercel-CDN-Cache-Control", "max-age=1, stale-while-revalidate=31536000, stale-if-error=31536000");
            return true;
        }
    }

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        // Vite puts a content hash in every file name under /assets, so a changed file always gets
        // a new name. Browsers can keep these for a year without asking again. sMaxAge is for a
        // host's own cache: Vercel's keeps only what has it. The build leaves a packed copy next to
        // each (vite.config.ts), a fifth smaller than what the server could pack in passing.
        registry.addResourceHandler("/assets/**")
                .addResourceLocations("classpath:/static/assets/")
                .setCacheControl(CacheControl.maxAge(Duration.ofDays(365)).sMaxAge(Duration.ofDays(365)).cachePublic().immutable())
                .resourceChain(false)
                .addResolver(new EncodedResourceResolver());

        registry.addResourceHandler("/images/**")
                .addResourceLocations("classpath:/public/images/")
                .setUseLastModified(false)
                .setEtagGenerator(WebConfig::size)
                .setCacheControl(CacheControl.maxAge(Duration.ofDays(7)).sMaxAge(Duration.ofDays(7)).cachePublic());

        // Everything else: real files (favicon.ico, theme.js), or the React app itself for page
        // addresses like /library, so deep links and browser refreshes work. Browsers must not check
        // for a new version by date: Vercel gives every file of every build the same one, so nothing
        // would ever be new. false: remembering what each address leads to would never end, as any
        // address leads to the app.
        registry.addResourceHandler("/**")
                .addResourceLocations("classpath:/static/", "classpath:/public/")
                .setUseLastModified(false)
                .resourceChain(false)
                .addResolver(new SpaFallbackResolver());
    }

    /** Tells one version of a picture from the next. */
    private static String size(Resource picture) {
        try {
            return "\"" + picture.contentLength() + "\"";
        } catch (IOException e) {
            return null; // no tag: the browser loads it again
        }
    }

    /** Returns index.html for page addresses that are not files, so React Router can show them. */
    static class SpaFallbackResolver extends PathResourceResolver {

        @Override
        protected Resource getResource(String resourcePath, Resource location) throws IOException {
            Resource file = resourcePath.isEmpty() ? null : super.getResource(resourcePath, location);
            if (file != null) {
                return file;
            }
            // Unknown API addresses, missing images and missing files (anything with a dot in its
            // last segment) get a real 404 instead of the site's HTML.
            String lastSegment = resourcePath.substring(resourcePath.lastIndexOf('/') + 1);
            if (resourcePath.startsWith("api/") || resourcePath.equals("api")
                    || resourcePath.startsWith("images/") || resourcePath.startsWith("media/") || lastSegment.contains(".")) {
                return null;
            }
            Resource index = location.createRelative("index.html");
            return index.exists() && index.isReadable() ? index : null;
        }
    }
}
