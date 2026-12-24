package com.gamelarp.media;

import java.time.Duration;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
class MediaController {
    private final MediaStore media;

    MediaController(MediaStore media) {
        this.media = media;
    }

    @GetMapping("/media/{name:[A-Za-z0-9_-]+\\.jpg}")
    ResponseEntity<byte[]> picture(@PathVariable String name) {
        // Browsers can keep it, because a new picture always gets a new name. A host's own cache (Vercel's)
        // forgets it after a day, so one that was deleted is gone for everybody by then.
        return media.content(name)
                .map(picture -> ResponseEntity.ok().contentType(MediaType.IMAGE_JPEG)
                        .cacheControl(CacheControl.maxAge(Duration.ofDays(30)).sMaxAge(Duration.ofDays(1)).cachePublic().immutable()).body(picture))
                .orElseGet(() -> ResponseEntity.notFound().build());
    }
}
