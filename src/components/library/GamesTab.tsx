import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  LayoutGrid,
  List,
  Pencil,
  Search,
  X,
} from "lucide-react";
import { useDeferredValue, useRef, useState } from "react";
import { GameArt, PainBar } from "@/components/GameArt";
import { GameCard } from "@/components/GameCard";
import { LibraryControl } from "@/components/LibraryControl";
import { BulkBar } from "@/components/library/BulkBar";
import { Hours } from "@/components/library/Hours";
import {
  GENRES,
  getGameBySlug,
  getGenreLabel,
  matchesGame,
  type Game,
  type GenreSlug,
} from "@/data/catalog";
import { useShelf } from "@/hooks/use-account";
import { useFeature } from "@/hooks/use-features";
import { showDate, showDay } from "@/lib/days";
import { openGameDialog } from "@/lib/game-dialog";
import {
  LIBRARY_STATUSES,
  STATUS_INFO,
  completedRuns,
  isFinished,
  isFull,
  viewLibrary,
  type LibraryEntry,
  type LibraryItem,
  type LibrarySort,
  type LibraryStats,
  type LibraryStatus,
} from "@/lib/library";
import { useRemembered } from "@/lib/remember";
import { carryArt } from "@/motion/carry-art";
import { useFlip } from "@/motion/use-flip";
import type { Shelf } from "@/routes/my-library";

export interface GamesFilter {
  status?: LibraryStatus | undefined;
  shelf?: Shelf | undefined;
  /** The order to start in, from links on the overview. */
  sort?: "hours" | "played" | undefined;
  genre?: GenreSlug | undefined;
  tag?: number | undefined;
  collection?: number | undefined;
}

/** The direction each sort starts in: newest, A to Z, most hours, most pain. */
const SORTS: { value: LibrarySort; label: string; descending: boolean }[] = [
  { value: "added", label: "Date added", descending: true },
  { value: "played", label: "Last played", descending: true },
  { value: "title", label: "Title", descending: false },
  { value: "year", label: "Release year", descending: true },
  { value: "hours", label: "Hours played", descending: true },
  { value: "pain", label: "Pain level", descending: true },
];

/** What each shelf holds, in the words the page uses for it. */
const SHELVES: { value: Shelf; label: string; about: string }[] = [
  { value: "favourites", label: "Favourites", about: "Games you marked as a favourite" },
  { value: "wishlist", label: "Wishlist", about: "Games you want to get" },
  { value: "owned", label: "Owned", about: "Games you said you own" },
  { value: "backlog", label: "Backlog", about: "Games you own and still plan to play" },
  { value: "replaying", label: "Replaying", about: "Games you finished and started again" },
  { value: "full", label: "100%", about: "Games you did everything in" },
  { value: "finished", label: "Finished", about: "Games you finished at least once" },
];

const PAGE = 60;

export function GamesTab({
  entries,
  stats,
  filter,
}: {
  entries: LibraryEntry[];
  stats: LibraryStats;
  filter: GamesFilter;
}) {
  const navigate = useNavigate({ from: "/my-library" });
  const more = useFeature("library");
  const { marks, tags, collections } = useShelf();
  const [query, setQuery] = useState("");
  const q = useDeferredValue(query);
  const [sort, setSort] = useState(SORTS.find((s) => s.value === filter.sort) ?? SORTS[0]!);
  const [descending, setDescending] = useState(true);
  const [layout, setLayout] = useRemembered("mylib.layout", ["list", "grid"], "list");
  const [shown, setShown] = useState(PAGE);
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const list = useRef<HTMLUListElement>(null);

  const markOf = new Map(marks.map((mark) => [mark.gameSlug, mark]));
  const inShelf = (slug: string, entry: LibraryEntry | undefined): boolean => {
    const mark = markOf.get(slug);
    switch (filter.shelf) {
      case "favourites":
        return mark?.favourite ?? false;
      case "wishlist":
        return mark?.wishlist ?? false;
      case "owned":
        return mark?.owned === true;
      case "backlog":
        return mark?.owned === true && entry?.status === "PLAN_TO_PLAY";
      case "replaying":
        return entry?.replaying ?? false;
      case "full":
        return entry ? isFull(entry) : false;
      case "finished":
        return entry ? isFinished(entry) : false;
      default:
        return true;
    }
  };
  const tagged = tags.find((t) => t.id === filter.tag);
  const collected = collections.find((c) => c.id === filter.collection);
  const keep = (slug: string, game: Game, entry: LibraryEntry | undefined) =>
    inShelf(slug, entry) &&
    (!filter.genre || game.genres.includes(filter.genre)) &&
    (!tagged || tagged.games.includes(slug)) &&
    (!collected || collected.games.includes(slug));

  const items = viewLibrary(
    entries,
    { status: filter.status ?? "ALL", query: q, sort: sort.value, descending },
    (entry, game) => keep(entry.gameSlug, game, entry),
  );
  // Marked, tagged or collected without being in the library: shown apart, without progress.
  const known = new Set(entries.map((e) => e.gameSlug));
  const outside =
    filter.status || !(filter.shelf || tagged || collected)
      ? []
      : [
          ...new Set([
            ...marks.map((m) => m.gameSlug),
            ...(tagged?.games ?? []),
            ...(collected?.games ?? []),
          ]),
        ]
          .filter((slug) => !known.has(slug))
          .map(getGameBySlug)
          .filter((game) => game !== undefined)
          .filter((game) => keep(game.slug, game, undefined) && matchesGame(game, q));

  const beforeChange = useFlip(list, items.map((item) => item.entry.gameSlug).join());
  const change = (patch: GamesFilter) => {
    beforeChange();
    setShown(PAGE);
    void navigate({
      to: "/my-library",
      search: (prev) => ({ ...prev, ...patch }),
      replace: true,
      resetScroll: false,
      viewTransition: false,
    });
  };
  const filtered =
    q.trim() || filter.status || filter.shelf || filter.genre || filter.tag || filter.collection;
  const clear = () => {
    setQuery("");
    change({
      status: undefined,
      shelf: undefined,
      genre: undefined,
      tag: undefined,
      collection: undefined,
    });
  };

  const visible = items.slice(0, shown);
  const toggle = (slug: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(slug)) next.add(slug);
      return next;
    });
  const count = (shelf: Shelf) => {
    if (shelf === "favourites") return marks.filter((m) => m.favourite).length;
    if (shelf === "wishlist") return marks.filter((m) => m.wishlist).length;
    if (shelf === "owned") return marks.filter((m) => m.owned).length;
    if (shelf === "replaying") return entries.filter((e) => e.replaying).length;
    if (shelf === "full") return entries.filter(isFull).length;
    if (shelf === "finished") return entries.filter(isFinished).length;
    return entries.filter((e) => e.status === "PLAN_TO_PLAY" && markOf.get(e.gameSlug)?.owned)
      .length;
  };
  const shelf = SHELVES.find((s) => s.value === filter.shelf);
  const chips: { label: string; off: GamesFilter }[] = [
    ...(shelf ? [{ label: shelf.label, off: { shelf: undefined } }] : []),
    ...(filter.genre ? [{ label: getGenreLabel(filter.genre), off: { genre: undefined } }] : []),
    ...(tagged ? [{ label: tagged.name, off: { tag: undefined } }] : []),
    ...(collected ? [{ label: collected.name, off: { collection: undefined } }] : []),
  ];

  return (
    <>
      <StatusBar
        stats={stats}
        value={filter.status ?? "ALL"}
        onChange={(status) => change({ status: status === "ALL" ? undefined : status })}
      />
      {more && (
        <div className="shelves" role="group" aria-label="Shelves">
          {SHELVES.map((s) => (
            <button
              key={s.value}
              type="button"
              className="chip"
              title={s.about}
              aria-pressed={filter.shelf === s.value}
              onClick={() => change({ shelf: filter.shelf === s.value ? undefined : s.value })}
            >
              {s.label}
              <span className="n">{count(s.value)}</span>
            </button>
          ))}
          <select
            aria-label="Genre"
            value={filter.genre ?? ""}
            onChange={(e) => change({ genre: (e.target.value || undefined) as GenreSlug })}
          >
            <option value="">Any genre</option>
            {GENRES.map((g) => (
              <option key={g.slug} value={g.slug}>
                {g.name}
              </option>
            ))}
          </select>
          {tags.length > 0 && (
            <select
              aria-label="Tag"
              value={filter.tag ?? ""}
              onChange={(e) => change({ tag: Number(e.target.value) || undefined })}
            >
              <option value="">Any tag</option>
              {tags.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.games.length})
                </option>
              ))}
            </select>
          )}
          {collections.length > 0 && (
            <select
              aria-label="Collection"
              value={filter.collection ?? ""}
              onChange={(e) => change({ collection: Number(e.target.value) || undefined })}
            >
              <option value="">Any collection</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.games.length})
                </option>
              ))}
            </select>
          )}
        </div>
      )}
      <div className="shelf-tools" role="search">
        <label className="field-icon">
          <Search aria-hidden="true" />
          <input
            type="search"
            placeholder="Title, studio or genre"
            aria-label="Search your library"
            value={query}
            onChange={(e) => {
              beforeChange();
              setQuery(e.target.value);
            }}
          />
        </label>
        <select
          aria-label="Sort by"
          value={sort.value}
          onChange={(e) => {
            const next = SORTS.find((s) => s.value === e.target.value) ?? SORTS[0]!;
            beforeChange();
            setSort(next);
            setDescending(next.descending);
          }}
        >
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="icon-btn"
          onClick={() => {
            beforeChange();
            setDescending(!descending);
          }}
          aria-label={descending ? "Sorted high to low. Reverse" : "Sorted low to high. Reverse"}
        >
          {descending ? (
            <ArrowDownWideNarrow aria-hidden="true" />
          ) : (
            <ArrowUpNarrowWide aria-hidden="true" />
          )}
        </button>
        {more && (
          <button
            type="button"
            className="icon-btn"
            onClick={() => setLayout(layout === "list" ? "grid" : "list")}
            aria-label={layout === "list" ? "Show as a grid" : "Show as a list"}
          >
            {layout === "list" ? <LayoutGrid aria-hidden="true" /> : <List aria-hidden="true" />}
          </button>
        )}
        {more && (
          <button
            type="button"
            className="btn ghost"
            aria-pressed={picked !== null}
            onClick={() => setPicked(picked ? null : new Set())}
          >
            {picked ? "Stop selecting" : "Select"}
          </button>
        )}
        <p className="meta" role="status">
          {items.length} of {entries.length}
        </p>
      </div>
      {chips.length > 0 && (
        <div className="chips">
          {chips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              className="chip"
              aria-label={`Stop filtering by ${chip.label}`}
              onClick={() => change(chip.off)}
            >
              {chip.label}
              <X aria-hidden="true" />
            </button>
          ))}
          <button type="button" className="btn sm ghost" onClick={clear}>
            Clear all
          </button>
        </div>
      )}
      {picked && (
        <BulkBar
          picked={picked}
          shown={visible.map((i) => i.entry.gameSlug)}
          all={items.map((i) => i.entry.gameSlug)}
          onPick={setPicked}
        />
      )}
      {items.length === 0 && outside.length === 0 ? (
        <div className="empty small">
          <h2>{shelf && !q ? shelf.about : "No games match"}</h2>
          {shelf && !q && <p>None yet. The menu on any game puts it here</p>}
          <button type="button" className="btn sm ghost" onClick={clear}>
            Show all games
          </button>
        </div>
      ) : (
        <ul className={layout === "grid" && more ? "grid" : "shelf"} ref={list}>
          {visible.map((item) => (
            <li key={item.entry.gameSlug} className={picked ? "picking" : undefined}>
              {picked && (
                <label className="pick">
                  <input
                    type="checkbox"
                    checked={picked.has(item.entry.gameSlug)}
                    onChange={() => toggle(item.entry.gameSlug)}
                  />
                  <span className="sr-only">Select {item.game.title}</span>
                </label>
              )}
              {layout === "grid" && more ? <GameCard game={item.game} /> : <ShelfRow item={item} />}
            </li>
          ))}
        </ul>
      )}
      {items.length > shown && (
        <div className="more">
          <button type="button" className="btn" onClick={() => setShown(shown + PAGE)}>
            Show {Math.min(PAGE, items.length - shown)} more
          </button>
          <p className="meta">
            {shown} of {items.length} shown
          </p>
        </div>
      )}
      {outside.length > 0 && (
        <section aria-label="Not in your library">
          {items.length > 0 && <h2 className="quiet-head">Not in your library yet</h2>}
          <ul className="grid">
            {outside.map((game) => (
              <li key={game.slug}>
                <GameCard game={game} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {!filtered && entries.length > 0 && more && marks.every((m) => m.owned === null) && (
        <p className="meta hint">
          Say which games you own in a game&apos;s menu, and Backlog fills up by itself
        </p>
      )}
    </>
  );
}

/** One bar split by status. Its legend is the filter. */
function StatusBar({
  stats,
  value,
  onChange,
}: {
  stats: LibraryStats;
  value: LibraryStatus | "ALL";
  onChange: (status: LibraryStatus | "ALL") => void;
}) {
  return (
    <div className="status">
      <div className="status-bar" aria-hidden="true">
        {LIBRARY_STATUSES.map((status) => (
          <i
            key={status}
            className={`${STATUS_INFO[status].className}${value === "ALL" || value === status ? "" : " off"}`}
            style={{ flexGrow: stats.byStatus[status] }}
          />
        ))}
      </div>
      <div className="status-keys" role="group" aria-label="Filter by status">
        <button type="button" aria-pressed={value === "ALL"} onClick={() => onChange("ALL")}>
          All
          <span className="n">{stats.total}</span>
        </button>
        {LIBRARY_STATUSES.map((status) => (
          <button
            key={status}
            type="button"
            className={STATUS_INFO[status].className}
            aria-pressed={value === status}
            onClick={() => onChange(status)}
          >
            <i aria-hidden="true" />
            {STATUS_INFO[status].label}
            <span className="n">{stats.byStatus[status]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function ShelfRow({ item }: { item: LibraryItem }) {
  const { entry, game } = item;
  const { tags } = useShelf();
  const mine = tags.filter((t) => t.games.includes(game.slug));
  const last = completedRuns(entry).at(-1);
  return (
    <article className={`shelf-row ${STATUS_INFO[entry.status].className}`} data-art-holder="">
      <div className="shelf-cover" data-art={game.slug}>
        <GameArt game={game} kind="cover" sizes="96px" />
      </div>
      <div className="shelf-title">
        <h3>
          <Link
            to="/games/$slug"
            params={{ slug: game.slug }}
            onClick={(e) => carryArt(e.currentTarget, game.slug)}
          >
            {game.title}
          </Link>
        </h3>
        <p className="meta">
          <span>{game.genres.map(getGenreLabel).join(", ")}</span>
          <span>Added {showDate(entry.addedAt)}</span>
          {last?.completedOn && <span>Finished {showDay(last.completedOn)}</span>}
          {entry.timeConflict && <span className="warn">Two playtimes to pick from</span>}
        </p>
        <PainBar pain={game.pain} />
        {mine.length > 0 && <p className="meta">{mine.map((t) => t.name).join(", ")}</p>}
        {entry.notes && <p className="shelf-note">{entry.notes}</p>}
      </div>
      <Hours item={item} />
      <LibraryControl gameSlug={game.slug} title={game.title} />
      <button
        type="button"
        className="icon-btn"
        onClick={() => openGameDialog(game.slug)}
        aria-label={`Edit hours and notes for ${game.title}`}
      >
        <Pencil aria-hidden="true" />
      </button>
    </article>
  );
}
