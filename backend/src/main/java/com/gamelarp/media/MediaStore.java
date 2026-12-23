package com.gamelarp.media;

import com.gamelarp.account.AccountEvents;
import com.gamelarp.web.RateLimit;
import com.gamelarp.web.Tokens;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Iterator;
import java.util.List;
import java.util.Set;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReadParam;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.stream.ImageOutputStream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

/**
 * Uploaded pictures, in &lt;gamelarp.data-dir&gt;/media and served from /media/. Every upload is
 * decoded and written again as a new JPEG, so nothing that isn't a picture survives, and neither
 * does what a camera hides in one (place, time, model). Names are random and never the player's.
 */
@Component
public class MediaStore {
    /** The size it is made to fit, and whether it is cut to exactly that shape. */
    public enum Kind {
        AVATAR(256, 256, true), BANNER(1600, 400, true), COVER(1920, 1080, false), SHOT(1920, 1080, false);

        final int width;
        final int height;
        final boolean cut;

        Kind(int width, int height, boolean cut) {
            this.width = width;
            this.height = height;
            this.cut = cut;
        }
    }

    public record Saved(String name, int width, int height) {}

    private static final Logger log = LoggerFactory.getLogger(MediaStore.class);
    private static final Set<String> FORMATS = Set.of("JPEG", "png");
    private static final long MAX_PIXELS = 40_000_000;
    private static final int THUMB = 480;

    private final JdbcClient db;
    private final RateLimit limits;
    private final Path folder;

    public MediaStore(JdbcClient db, RateLimit limits, @Value("${gamelarp.data-dir}") Path dataDir) {
        this.db = db;
        this.limits = limits;
        this.folder = dataDir.resolve("media").toAbsolutePath();
    }

    public Path folder() {
        return folder;
    }

    /** Also writes a small version, named like thumb(). */
    public Saved save(long owner, Kind kind, MultipartFile file) {
        try {
            return save(owner, kind, file.getBytes());
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The picture didn't arrive. Try again.");
        }
    }

    public Saved save(long owner, Kind kind, byte[] bytes) {
        limits.check("upload:" + owner, 60, Duration.ofHours(1));
        try {
            BufferedImage picture = fit(read(bytes, kind), kind.width, kind.height, kind.cut);
            String name = Tokens.random().substring(0, 24) + ".jpg";
            Files.createDirectories(folder);
            write(picture, folder.resolve(name));
            write(fit(picture, THUMB, THUMB, false), folder.resolve(thumb(name)));
            db.sql("INSERT INTO media (name, owner_id, kind, width, height, bytes) VALUES (?, ?, ?, ?, ?, ?)")
                    .params(name, owner, kind.name(), picture.getWidth(), picture.getHeight(), Files.size(folder.resolve(name)))
                    .update();
            return new Saved(name, picture.getWidth(), picture.getHeight());
        } catch (IOException e) {
            log.warn("Could not store an upload in {}", folder, e);
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "The picture couldn't be saved. Try again.");
        }
    }

    public static String thumb(String name) {
        return name.replace(".jpg", "-s.jpg");
    }

    public void delete(String name) {
        db.sql("DELETE FROM media WHERE name = ?").param(name).update();
        deleteFiles(name);
    }

    /** A deleted account takes its own pictures along, but only once the deletion went through. */
    @EventListener
    public void closing(AccountEvents.Closing e) {
        List<String> names = db.sql("SELECT name FROM media WHERE owner_id = ? AND kind IN ('AVATAR', 'BANNER')")
                .param(e.userId()).query(String.class).list();
        db.sql("DELETE FROM media WHERE owner_id = ? AND kind IN ('AVATAR', 'BANNER')").param(e.userId()).update();
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                names.forEach(MediaStore.this::deleteFiles);
            }
        });
    }

    private void deleteFiles(String name) {
        try {
            Files.deleteIfExists(folder.resolve(name));
            Files.deleteIfExists(folder.resolve(thumb(name)));
        } catch (IOException e) {
            log.warn("Could not delete {}", name, e);
        }
    }

    /** Uploads that nothing shows anymore, a week after they arrived. */
    @Scheduled(cron = "0 40 4 * * *")
    public void deleteUnused() {
        LocalDateTime old = LocalDateTime.now(ZoneOffset.UTC).minusDays(7);
        for (String name : db.sql("SELECT name FROM media WHERE created_at < ?").param(old).query(String.class).list()) {
            int uses = db.sql("""
                            SELECT (SELECT COUNT(*) FROM profiles WHERE avatar = :name OR banner = :name)
                              + (SELECT COUNT(*) FROM catalog_games WHERE content LIKE :inside OR draft LIKE :inside)
                              + (SELECT COUNT(*) FROM site_content WHERE content LIKE :inside)""")
                    .param("name", name).param("inside", "%" + name + "%").query(Integer.class).single();
            if (uses == 0) {
                delete(name);
            }
        }
    }

    /** Looks at the format and size before decoding, so a small file can't unpack into gigabytes. */
    private static BufferedImage read(byte[] bytes, Kind kind) throws IOException {
        try (var in = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            Iterator<ImageReader> readers = ImageIO.getImageReaders(in);
            if (!readers.hasNext()) {
                throw refused("Use a JPEG or PNG picture.");
            }
            ImageReader reader = readers.next();
            try {
                if (!FORMATS.contains(reader.getFormatName())) {
                    throw refused("Use a JPEG or PNG picture.");
                }
                reader.setInput(in, true, true);
                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                if ((long) width * height > MAX_PIXELS) {
                    throw refused("That picture is too large. Use one under 40 megapixels.");
                }
                if (width < 128 || height < 128) {
                    throw refused("That picture is too small. Use one of at least 128 by 128 pixels.");
                }
                ImageReadParam param = reader.getDefaultReadParam();
                int step = Math.max(1, Math.min(width / (kind.width * 2), height / (kind.height * 2)));
                param.setSourceSubsampling(step, step, 0, 0);
                return reader.read(0, param);
            } catch (IOException | IllegalArgumentException broken) {
                throw refused("That file is damaged, or not a picture.");
            } finally {
                reader.dispose();
            }
        }
    }

    private static BufferedImage fit(BufferedImage from, int width, int height, boolean cut) {
        double scale = cut ? Math.max((double) width / from.getWidth(), (double) height / from.getHeight())
                : Math.min(1, Math.min((double) width / from.getWidth(), (double) height / from.getHeight()));
        int w = Math.max(1, (int) Math.round(from.getWidth() * scale));
        int h = Math.max(1, (int) Math.round(from.getHeight() * scale));
        BufferedImage to = new BufferedImage(cut ? width : w, cut ? height : h, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = to.createGraphics();
        // JPEG has no transparency; the site's dark floor shows through instead.
        g.setColor(new Color(0x110d2b));
        g.fillRect(0, 0, to.getWidth(), to.getHeight());
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
        g.drawImage(from, (to.getWidth() - w) / 2, (to.getHeight() - h) / 2, w, h, null);
        g.dispose();
        return to;
    }

    private static void write(BufferedImage picture, Path to) throws IOException {
        var writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        // Closing the image stream leaves the file open, so both are named.
        try (OutputStream file = Files.newOutputStream(to); ImageOutputStream out = ImageIO.createImageOutputStream(file)) {
            ImageWriteParam param = writer.getDefaultWriteParam();
            param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            param.setCompressionQuality(0.86f);
            writer.setOutput(out);
            writer.write(null, new IIOImage(picture, null, null), param);
        } finally {
            writer.dispose();
        }
    }

    private static ResponseStatusException refused(String why) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, why);
    }
}
