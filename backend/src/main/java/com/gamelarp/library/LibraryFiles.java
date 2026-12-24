package com.gamelarp.library;

import static com.gamelarp.library.LibraryService.cleanNotes;
import static com.gamelarp.library.LibraryService.error;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gamelarp.catalog.GameCatalog;
import com.gamelarp.library.LibraryRequests.Completion;
import com.gamelarp.library.LibraryRequests.Entry;
import com.gamelarp.library.LibraryRequests.Run;
import com.gamelarp.library.LibraryRequests.Session;
import com.gamelarp.library.ShelfService.Mark;
import com.gamelarp.library.ShelfService.Shelf;
import com.gamelarp.library.ShelfService.Tag;
import com.gamelarp.web.RateLimit;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.text.Normalizer;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.interceptor.TransactionAspectSupport;
import org.springframework.web.server.ResponseStatusException;

/**
 * A library as a file: CSV for spreadsheets, JSON for everything. The format is described on the
 * import page and in docs/gamelarp-expansion.md; "version" changes when an old file would be read
 * differently.
 *
 * <p>Importing the same file twice changes nothing the second time: games are matched by slug,
 * hours are totals and not additions, and a dated session that is already there is left alone.
 */
@Service
public class LibraryFiles {
    static final String FORMAT = "gamelarp-library";
    static final int VERSION = 1;
    static final int MAX_ROWS = 2000;
    private static final List<String> COLUMNS = List.of("slug", "title", "status", "hours", "completion", "completed_on",
            "favourite", "wishlist", "owned", "tags", "notes");

    private final LibraryService library;
    private final LibraryRepository entries;
    private final ShelfService shelf;
    private final GameCatalog catalog;
    private final ObjectMapper mapper;
    private final JdbcClient db;
    private final RateLimit limits;

    public LibraryFiles(LibraryService library, LibraryRepository entries, ShelfService shelf, GameCatalog catalog,
                        ObjectMapper mapper, JdbcClient db, RateLimit limits) {
        this.library = library;
        this.entries = entries;
        this.shelf = shelf;
        this.catalog = catalog;
        this.mapper = mapper;
        this.db = db;
        this.limits = limits;
    }

    // --- Export ----------------------------------------------------------------------------------

    /** One game with everything the player saved about it. Empty fields are null. */
    record Item(String slug, String title, LibraryStatus status, Integer hours, Integer minutes, String notes, Instant addedAt,
                Boolean favourite, Boolean wishlist, Boolean owned, List<String> tags, List<RunLine> playthroughs,
                List<SessionLine> sessions) {}

    record RunLine(int run, Completion completion, LocalDate startedOn, LocalDate completedOn) {}

    record SessionLine(LocalDate playedOn, int minutes, String note) {}

    record CollectionLine(String name, String description, List<String> games) {}

    record File(String format, int version, Instant exportedAt, List<Item> games, List<CollectionLine> collections) {}

    private List<Item> items(long userId, Shelf shelf) {
        Map<String, Entry> byGame = library.list(userId).stream()
                .collect(Collectors.toMap(Entry::gameSlug, Function.identity(), (a, b) -> a, LinkedHashMap::new));
        Map<String, Mark> marks = shelf.marks().stream().collect(Collectors.toMap(Mark::gameSlug, Function.identity()));
        Map<String, List<Session>> sessions = library.sessions(userId).stream().collect(Collectors.groupingBy(Session::gameSlug));
        Map<String, List<String>> tags = new HashMap<>();
        for (Tag tag : shelf.tags()) {
            tag.games().forEach(slug -> tags.computeIfAbsent(slug, s -> new ArrayList<>()).add(tag.name()));
        }
        Set<String> slugs = new LinkedHashSet<>(byGame.keySet());
        slugs.addAll(marks.keySet());
        slugs.addAll(tags.keySet());
        return slugs.stream().map(slug -> {
            Entry e = byGame.get(slug);
            Mark m = marks.get(slug);
            return new Item(slug, catalog.title(slug), e == null ? null : e.status(), e == null ? null : e.hoursPlayed(),
                    e == null ? null : e.minutesPlayed(), e == null ? null : e.notes(), e == null ? null : e.addedAt(),
                    m != null && m.favourite(), m != null && m.wishlist(), m == null ? null : m.owned(),
                    tags.getOrDefault(slug, List.of()),
                    e == null ? List.of() : e.runs().stream().map(r -> new RunLine(r.run(), r.completed() ? r.kind() : null,
                            r.startedOn(), r.completed() ? r.completedOn() : null)).toList(),
                    sessions.getOrDefault(slug, List.of()).stream()
                            .map(s -> new SessionLine(s.playedOn(), s.minutes(), s.note())).toList());
        }).toList();
    }

    @Transactional(readOnly = true)
    public File file(long userId) {
        Shelf all = shelf.shelf(userId);
        return new File(FORMAT, VERSION, Instant.now(), items(userId, all),
                all.collections().stream().map(c -> new CollectionLine(c.name(), c.description(), c.games())).toList());
    }

    public String json(long userId) {
        try {
            return mapper.writerWithDefaultPrettyPrinter().writeValueAsString(file(userId));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    @Transactional(readOnly = true)
    public String csv(long userId) {
        // The byte-order mark makes Excel read the file as UTF-8.
        StringBuilder out = new StringBuilder("\uFEFF").append(String.join(",", COLUMNS)).append("\r\n");
        for (Item item : items(userId, shelf.shelf(userId))) {
            RunLine last = item.playthroughs().stream().filter(r -> r.completion() != null).reduce((a, b) -> b).orElse(null);
            List<String> cells = Arrays.asList(item.slug(), item.title(), text(item.status()), text(item.hours()),
                    last == null ? "" : text(last.completion()), last == null ? "" : text(last.completedOn()),
                    yes(item.favourite()), yes(item.wishlist()), item.owned() == null ? "" : item.owned() ? "yes" : "no",
                    String.join("; ", item.tags()), text(item.notes()));
            out.append(cells.stream().map(LibraryFiles::cell).collect(Collectors.joining(","))).append("\r\n");
        }
        return out.toString();
    }

    private static String text(Object value) {
        return value == null ? "" : value.toString();
    }

    private static String yes(Boolean value) {
        return Boolean.TRUE.equals(value) ? "yes" : "";
    }

    /** Quoted where needed. A cell that a spreadsheet would run as a formula gets a ' in front. */
    static String cell(String value) {
        String safe = !value.isEmpty() && "=+-@\t\r".indexOf(value.charAt(0)) >= 0 ? "'" + value : value;
        return safe.matches("(?s).*[\",\r\n].*") ? "\"" + safe.replace("\"", "\"\"") + "\"" : safe;
    }

    // --- Import ----------------------------------------------------------------------------------

    /** What to do with a game that is already in the library. */
    public enum Policy {
        /** Leave it as it is. */
        SKIP,
        /** Fill in what is missing and keep everything that is there. */
        MERGE,
        /** Take the file's values wherever the file has one. */
        OVERWRITE
    }

    /** @param choices for rows with an unclear title: row number to slug, or "" to leave the row out */
    public record Import(@Pattern(regexp = "csv|json", message = "Pick a CSV or JSON file.") @NotNull String format,
                         @NotBlank(message = "That file is empty.")
                         @Size(max = 2_000_000, message = "That file is too big. The limit is 2 MB.") String content,
                         Policy policy, Map<Integer, String> choices, boolean preview) {}

    public enum Outcome { ADDED, UPDATED, UNCHANGED, SKIPPED, CHOOSE, FAILED }

    public record Candidate(String slug, String title) {}

    public record Row(int row, String title, String gameSlug, Outcome outcome, String message, List<Candidate> candidates) {}

    public record Report(boolean preview, Map<Outcome, Integer> summary, List<Row> rows) {}

    /** A preview does the whole import and then takes it back, so it can't promise something else. */
    @Transactional
    public Report run(long userId, Import request) {
        limits.check("import:" + userId, 40, Duration.ofHours(1));
        List<Line> lines = request.format().equals("csv") ? readCsv(request.content()) : readJson(request.content());
        if (lines.size() > MAX_ROWS) {
            throw error(HttpStatus.BAD_REQUEST, "That file has " + lines.size() + " games. The limit is " + MAX_ROWS + ".");
        }
        Policy policy = request.policy() == null ? Policy.MERGE : request.policy();
        Map<Integer, String> choices = request.choices() == null ? Map.of() : request.choices();
        Map<String, List<String>> titles = titles();
        Set<String> seen = new HashSet<>();
        List<Row> rows = new ArrayList<>();
        for (Line line : lines) {
            rows.add(importLine(userId, line, policy, choices.get(line.row()), titles, seen));
        }
        Map<Outcome, Integer> summary = new EnumMap<>(Outcome.class);
        rows.forEach(row -> summary.merge(row.outcome(), 1, Integer::sum));
        if (request.preview()) {
            TransactionAspectSupport.currentTransactionStatus().setRollbackOnly();
        } else {
            library.record(userId, null, "IMPORT", summary.entrySet().stream()
                    .map(e -> e.getValue() + " " + e.getKey().name().toLowerCase(Locale.ROOT)).collect(Collectors.joining(", ")));
        }
        return new Report(request.preview(), summary, rows);
    }

    private Row importLine(long userId, Line line, Policy policy, String choice, Map<String, List<String>> titles, Set<String> seen) {
        String name = line.item() == null ? line.name() : first(line.item().title(), line.item().slug());
        if (line.problem() != null) {
            return new Row(line.row(), name, null, Outcome.FAILED, line.problem(), List.of());
        }
        String slug = line.item().slug();
        if (slug == null || !catalog.isPublished(slug)) {
            if ("".equals(choice)) {
                return new Row(line.row(), name, null, Outcome.SKIPPED, "Left out", List.of());
            }
            List<String> found = choice != null && catalog.isPublished(choice) ? List.of(choice) : match(line.item().title(), titles);
            if (found.isEmpty()) {
                return new Row(line.row(), name, null, Outcome.FAILED, "Not in the GameLarp catalog", List.of());
            }
            if (found.size() > 1 || (choice == null && !titles.getOrDefault(normal(line.item().title()), List.of()).equals(found))) {
                return new Row(line.row(), name, null, Outcome.CHOOSE, "Which game is this?",
                        found.stream().map(s -> new Candidate(s, catalog.title(s))).toList());
            }
            slug = found.getFirst();
        }
        if (!seen.add(slug)) {
            return new Row(line.row(), name, slug, Outcome.SKIPPED, "The same game is higher up in the file", List.of());
        }
        try {
            return new Row(line.row(), catalog.title(slug), slug, apply(userId, slug, line.item(), policy), null, List.of());
        } catch (ResponseStatusException e) {
            return new Row(line.row(), name, slug, Outcome.FAILED, e.getReason(), List.of());
        }
    }

    private Outcome apply(long userId, String slug, Item item, Policy policy) {
        String before = fingerprint(userId, slug);
        boolean known = entries.exists(userId, slug);
        if (policy == Policy.SKIP && !before.equals(NOTHING)) {
            return Outcome.SKIPPED;
        }
        boolean overwrite = policy == Policy.OVERWRITE;
        if (item.status() != null && !known) {
            library.add(userId, slug, item.status(), null, null);
            LibraryEntry entry = library.find(userId, slug);
            if (item.addedAt() != null && item.addedAt().isBefore(Instant.now())) {
                entry.setAddedAt(item.addedAt());
            }
            addRuns(entry, item);
            library.changed(entry);
        } else if (known) {
            LibraryEntry entry = library.find(userId, slug);
            if (overwrite && item.status() != null && item.status() != entry.getStatus()) {
                RunLine last = item.playthroughs() == null || item.playthroughs().isEmpty() ? null : item.playthroughs().getLast();
                // Without a date in the file the date stays unknown; it is not today.
                library.setStatus(entry, item.status(), last == null ? null : last.completion(),
                        last == null ? null : last.completedOn());
            }
            library.changed(entry);
        }
        if (item.status() != null || known) {
            LibraryEntry entry = library.find(userId, slug);
            if (item.notes() != null && (overwrite || entry.getNotes() == null)) {
                entry.setNotes(cleanNotes(item.notes()));
            }
            addSessions(entry, item, overwrite || !known);
            library.changed(entry);
        }
        mark(userId, slug, item, overwrite);
        for (String tag : item.tags() == null ? List.<String>of() : item.tags()) {
            shelf.setTagged(userId, shelf.tag(userId, tag), slug, true);
        }
        if (before.equals(NOTHING)) {
            return Outcome.ADDED;
        }
        return before.equals(fingerprint(userId, slug)) ? Outcome.UNCHANGED : Outcome.UPDATED;
    }

    /** Replaces the playthrough that "completed" created with the ones in the file. */
    private void addRuns(LibraryEntry entry, Item item) {
        List<RunLine> runs = item.playthroughs() == null ? List.of() : item.playthroughs();
        if (runs.isEmpty()) {
            return;
        }
        db.sql("DELETE FROM playthroughs WHERE entry_id = ?").param(entry.getId()).update();
        int number = 1;
        for (RunLine run : runs) {
            library.insertRun(entry, number++, run.completion() != null, run.completion(), run.startedOn(), run.completedOn());
        }
        List<Run> saved = library.runs(entry);
        if (entry.getStatus() == LibraryStatus.COMPLETED && !saved.getLast().completed()) {
            library.setStatus(entry, LibraryStatus.COMPLETED, Completion.MAIN, null);
        }
    }

    /**
     * Sessions that aren't there yet are added. The file's total is a total: it only counts when the
     * player has none of their own, or chose to overwrite it.
     */
    private void addSessions(LibraryEntry entry, Item item, boolean takeTotal) {
        List<Session> there = db.sql("SELECT id, '' AS game_slug, played_on, minutes, note, source FROM play_sessions WHERE entry_id = ?")
                .param(entry.getId()).query(Session.class).list();
        List<SessionLine> mine = new ArrayList<>(there.stream()
                .map(s -> new SessionLine(s.playedOn(), s.minutes(), s.note())).toList());
        int dated = mine.stream().mapToInt(SessionLine::minutes).sum();
        int total = entry.getUndatedMinutes() + dated;
        for (SessionLine session : item.sessions() == null ? List.<SessionLine>of() : item.sessions()) {
            if (mine.remove(session)) {
                continue;
            }
            library.insertSession(entry, session.playedOn(), session.minutes(), session.note(), "IMPORT", null);
            dated += session.minutes();
        }
        Integer fileTotal = item.minutes() != null ? item.minutes() : item.hours() == null ? null : Integer.valueOf(item.hours() * 60);
        // Whole hours in a CSV file don't undo the minutes behind the same number of hours.
        boolean same = fileTotal != null && item.minutes() == null && LibraryService.toHours(total) == item.hours();
        if (fileTotal != null && !same && (takeTotal || total == 0)) {
            total = fileTotal;
        }
        entry.setUndatedMinutes(Math.max(0, total - dated));
    }

    private void mark(long userId, String slug, Item item, boolean overwrite) {
        Boolean owned = db.sql("SELECT owned FROM game_marks WHERE user_id = ? AND game_slug = ? AND owned IS NOT NULL")
                .params(userId, slug).query(Boolean.class).optional().orElse(null);
        Boolean favourite = overwrite ? item.favourite() : Boolean.TRUE.equals(item.favourite()) ? Boolean.TRUE : null;
        Boolean wishlist = overwrite ? item.wishlist() : Boolean.TRUE.equals(item.wishlist()) ? Boolean.TRUE : null;
        String newOwned = item.owned() == null || (owned != null && !overwrite) ? null : item.owned() ? "YES" : "NO";
        if (favourite != null || wishlist != null || newOwned != null) {
            shelf.mark(userId, slug, favourite, wishlist, newOwned);
        }
    }

    private static final String NOTHING = "";

    /** Everything an import can change about one game, to tell "updated" from "unchanged". */
    private String fingerprint(long userId, String slug) {
        String entry = db.sql("SELECT CONCAT(e.id, '|', e.status, '|', e.hours_played, '|', e.undated_minutes, '|', COALESCE(e.notes, ''), '|', "
                        + "(SELECT COUNT(*) FROM play_sessions s WHERE s.entry_id = e.id), '|', "
                        + "(SELECT COUNT(*) FROM playthroughs p WHERE p.entry_id = e.id AND p.completed = TRUE)) "
                        + "FROM library_entries e WHERE e.user_id = ? AND e.game_slug = ? AND e.removed_at IS NULL")
                .params(userId, slug).query(String.class).optional().orElse("");
        String marks = db.sql("SELECT CONCAT(favourite, wishlist, CASE WHEN owned IS NULL THEN '-' WHEN owned = TRUE THEN 'y' ELSE 'n' END) "
                        + "FROM game_marks WHERE user_id = ? AND game_slug = ? "
                        + "AND (favourite = TRUE OR wishlist = TRUE OR owned IS NOT NULL)")
                .params(userId, slug).query(String.class).optional().orElse("");
        String tags = db.sql("SELECT t.name FROM tags t JOIN game_tags g ON g.tag_id = t.id WHERE t.user_id = ? AND g.game_slug = ? ORDER BY t.name")
                .params(userId, slug).query(String.class).list().stream().collect(Collectors.joining(","));
        return entry + marks + tags;
    }

    // --- Titles ----------------------------------------------------------------------------------

    private Map<String, List<String>> titles() {
        Map<String, List<String>> titles = new TreeMap<>();
        for (JsonNode game : catalog.published()) {
            String title = normal(game.path("title").asText());
            titles.computeIfAbsent(title, t -> new ArrayList<>()).add(game.path("slug").asText());
        }
        return titles;
    }

    /** The one game with exactly this title, or up to six whose titles contain it or start it. */
    static List<String> match(String title, Map<String, List<String>> titles) {
        String wanted = normal(title);
        if (wanted.isEmpty()) {
            return List.of();
        }
        List<String> exact = titles.get(wanted);
        if (exact != null) {
            return exact;
        }
        return titles.entrySet().stream()
                .filter(t -> t.getKey().contains(wanted) || (wanted.startsWith(t.getKey() + " ") && t.getKey().length() > 3))
                .flatMap(t -> t.getValue().stream()).limit(6).toList();
    }

    /** "Baldur's Gate™ 3" and "baldurs gate 3" are the same title. */
    static String normal(String title) {
        return Normalizer.normalize(title == null ? "" : title, Normalizer.Form.NFD).toLowerCase(Locale.ROOT)
                .replaceAll("[\\p{M}™®©'’.]", "").replaceAll("[^\\p{L}\\p{N}]+", " ").strip();
    }

    // --- Reading files ---------------------------------------------------------------------------

    /** One game in the file, or what is wrong with it. */
    private record Line(int row, Item item, String name, String problem) {}

    private List<Line> readJson(String content) {
        JsonNode root;
        try {
            root = mapper.readTree(content);
        } catch (JsonProcessingException e) {
            throw error(HttpStatus.BAD_REQUEST, "That is not a JSON file.");
        }
        if (!FORMAT.equals(root.path("format").asText()) || !root.path("games").isArray()) {
            throw error(HttpStatus.BAD_REQUEST, "That is not a GameLarp library file.");
        }
        if (root.path("version").asInt() > VERSION) {
            throw error(HttpStatus.BAD_REQUEST, "That file comes from a newer GameLarp than this one.");
        }
        List<Line> lines = new ArrayList<>();
        int number = 1;
        for (JsonNode game : root.path("games")) {
            Item item = null;
            String problem = null;
            try {
                item = mapper.treeToValue(game, Item.class);
                problem = problem(item);
            } catch (JsonProcessingException | IllegalArgumentException e) {
                problem = "Some of the values are not valid";
            }
            lines.add(new Line(number++, problem == null ? item : null, game.path("title").asText(game.path("slug").asText()), problem));
        }
        return lines;
    }

    private String problem(Item item) {
        if (item == null || Stream.of(item.tags(), item.playthroughs(), item.sessions()).filter(Objects::nonNull)
                .flatMap(List::stream).anyMatch(Objects::isNull)) {
            return "Some of the values are not valid";
        }
        if (item.slug() == null && item.title() == null) {
            return "No slug or title";
        }
        if (item.hours() != null && (item.hours() < 0 || item.hours() > 9999)
                || item.minutes() != null && (item.minutes() < 0 || item.minutes() > 9999 * 60)) {
            return "Hours must be a whole number between 0 and 9999";
        }
        if (item.notes() != null && item.notes().length() > 2000) {
            return "The note is longer than 2000 characters";
        }
        for (SessionLine s : item.sessions() == null ? List.<SessionLine>of() : item.sessions()) {
            if (s.playedOn() == null || !possible(s.playedOn()) || s.minutes() < 1 || s.minutes() > 1440) {
                return "A session needs a day in the past and 1 to 1440 minutes";
            }
        }
        for (RunLine r : item.playthroughs() == null ? List.<RunLine>of() : item.playthroughs()) {
            if (r.startedOn() != null && !possible(r.startedOn()) || r.completedOn() != null && !possible(r.completedOn())) {
                return "A playthrough needs days in the past";
            }
        }
        return null;
    }

    /** The same days as on the site: see PlayerClock.requirePast. */
    private static boolean possible(LocalDate day) {
        return day.getYear() >= 1970 && !day.isAfter(LocalDate.now(ZoneOffset.UTC).plusDays(1));
    }

    private List<Line> readCsv(String content) {
        List<List<String>> table = parseCsv(content.startsWith("\uFEFF") ? content.substring(1) : content);
        List<String> header = table.isEmpty() ? List.of() : table.getFirst().stream().map(c -> c.strip().toLowerCase(Locale.ROOT)).toList();
        if (!header.contains("slug") && !header.contains("title")) {
            throw error(HttpStatus.BAD_REQUEST, "The first line must name the columns, with at least \"slug\" or \"title\".");
        }
        List<Line> lines = new ArrayList<>();
        for (int i = 1; i < table.size(); i++) {
            Map<String, String> cells = new HashMap<>();
            for (int c = 0; c < Math.min(header.size(), table.get(i).size()); c++) {
                String value = table.get(i).get(c).strip();
                cells.put(header.get(c), value.matches("(?s)'[=+\\-@\t\r].*") ? value.substring(1) : value);
            }
            if (cells.values().stream().allMatch(String::isEmpty)) {
                continue;
            }
            String name = first(cells.get("title"), cells.get("slug"));
            try {
                Item item = csvItem(cells);
                String problem = problem(item);
                lines.add(new Line(i, problem == null ? item : null, name, problem));
            } catch (ResponseStatusException e) {
                lines.add(new Line(i, null, name, e.getReason()));
            }
        }
        return lines;
    }

    private static Item csvItem(Map<String, String> cells) {
        Function<String, String> get = column -> cleanNotes(cells.get(column));
        String status = get.apply("status");
        String hours = get.apply("hours");
        String completion = get.apply("completion");
        String day = get.apply("completed_on");
        LibraryStatus parsed;
        try {
            parsed = status == null ? null : LibraryStatus.valueOf(status.toUpperCase(Locale.ROOT).replace(' ', '_'));
        } catch (IllegalArgumentException e) {
            throw error(HttpStatus.BAD_REQUEST, "\"" + status + "\" is not a status. Use "
                    + Arrays.stream(LibraryStatus.values()).map(Enum::name).collect(Collectors.joining(", ")));
        }
        try {
            Integer total = hours == null ? null : Integer.valueOf(hours);
            Completion kind = completion == null ? parsed == LibraryStatus.COMPLETED ? Completion.MAIN : null
                    : Completion.valueOf(completion.toUpperCase(Locale.ROOT));
            LocalDate completedOn = day == null ? null : LocalDate.parse(day);
            String tags = get.apply("tags");
            return new Item(get.apply("slug"), get.apply("title"), parsed, total, null, get.apply("notes"), null,
                    bool(get.apply("favourite")), bool(get.apply("wishlist")), bool(get.apply("owned")),
                    tags == null ? List.of() : Arrays.stream(tags.split(";")).map(String::strip).filter(t -> !t.isEmpty()).toList(),
                    kind == null ? List.of() : List.of(new RunLine(1, kind, null, completedOn)), List.of());
        } catch (NumberFormatException e) {
            throw error(HttpStatus.BAD_REQUEST, "Hours must be a whole number between 0 and 9999");
        } catch (DateTimeParseException e) {
            throw error(HttpStatus.BAD_REQUEST, "Write the date as 2026-12-31");
        } catch (IllegalArgumentException e) {
            throw error(HttpStatus.BAD_REQUEST, "completion is MAIN or FULL");
        }
    }

    private static Boolean bool(String cell) {
        if (cell == null) {
            return null;
        }
        return switch (cell.toLowerCase(Locale.ROOT)) {
            case "yes", "true", "1" -> true;
            case "no", "false", "0" -> false;
            default -> throw error(HttpStatus.BAD_REQUEST, "\"" + cell + "\" should be yes or no");
        };
    }

    /** RFC 4180: quoted cells may hold commas, line breaks and doubled quotes. */
    static List<List<String>> parseCsv(String text) {
        List<List<String>> rows = new ArrayList<>();
        List<String> row = new ArrayList<>();
        StringBuilder cell = new StringBuilder();
        boolean quoted = false;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (quoted) {
                if (c != '"') {
                    cell.append(c);
                } else if (i + 1 < text.length() && text.charAt(i + 1) == '"') {
                    cell.append('"');
                    i++;
                } else {
                    quoted = false;
                }
            } else if (c == '"' && cell.isEmpty()) {
                quoted = true;
            } else if (c == ',') {
                row.add(cell.toString());
                cell.setLength(0);
            } else if (c == '\n' || c == '\r') {
                if (c == '\r' && i + 1 < text.length() && text.charAt(i + 1) == '\n') {
                    i++;
                }
                row.add(cell.toString());
                cell.setLength(0);
                rows.add(row);
                row = new ArrayList<>();
            } else {
                cell.append(c);
            }
        }
        if (quoted) {
            throw error(HttpStatus.BAD_REQUEST, "A quoted cell in that file never ends.");
        }
        if (!cell.isEmpty() || !row.isEmpty()) {
            row.add(cell.toString());
            rows.add(row);
        }
        return rows;
    }

    private static String first(String a, String b) {
        return a != null && !a.isBlank() ? a : b == null ? "" : b;
    }
}
