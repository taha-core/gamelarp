package com.gamelarp.web;

import com.gamelarp.feature.Features;
import com.gamelarp.media.MediaStore;
import java.io.IOException;
import java.time.Duration;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;

/**
 * Serves the React site that `npm run build` writes to src/main/resources/static, and the game
 * images in src/main/resources/public/images.
 */
@Configuration
public class WebConfig implements WebMvcConfigurer {

    private final Features features;
    private final MediaStore media;

    public WebConfig(Features features, MediaStore media) {
        this.features = features;
        this.media = media;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(features).addPathPatterns("/api/**");
    }

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        // Vite puts a content hash in every file name under /assets, so a changed file always gets
        // a new name. Browsers can keep these for a year without asking again. sMaxAge is for a
        // host's own cache: Vercel's keeps only what has it.
        registry.addResourceHandler("/assets/**")
                .addResourceLocations("classpath:/static/assets/")
                .setCacheControl(CacheControl.maxAge(Duration.ofDays(365)).sMaxAge(Duration.ofDays(365)).cachePublic().immutable());

        registry.addResourceHandler("/images/**")
                .addResourceLocations("classpath:/public/images/")
                .setUseLastModified(false)
                .setEtagGenerator(WebConfig::size)
                .setCacheControl(CacheControl.maxAge(Duration.ofDays(7)).sMaxAge(Duration.ofDays(7)).cachePublic());

        // Uploads. A new picture always gets a new name.
        registry.addResourceHandler("/media/**")
                .addResourceLocations(media.folder().toUri().toString().replaceAll("/?$", "/"))
                .setCacheControl(CacheControl.maxAge(Duration.ofDays(30)).cachePublic().immutable());

        // Everything else: real files (favicon.ico, robots.txt), or the React app itself for page
        // addresses like /games/elden-ring, so deep links and browser refreshes work.
        // no-cache makes browsers check for a new index.html after each rebuild. They must not check
        // by date: Vercel gives every file of every build the same one, so nothing would ever be new.
        registry.addResourceHandler("/**")
                .addResourceLocations("classpath:/static/", "classpath:/public/")
                .setUseLastModified(false)
                .setCacheControl(CacheControl.noCache())
                .resourceChain(true)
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
            Resource file = location.createRelative(resourcePath);
            if (!resourcePath.isEmpty() && file.exists() && file.isReadable()) {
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
