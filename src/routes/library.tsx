import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Search, X } from "lucide-react";
import { useRef, useState } from "react";
import { GameCard } from "@/components/GameCard";
import { Page } from "@/components/Page";
import { Segmented } from "@/components/Segmented";
import {
  GAMES,
  GENRES,
  filterAndSortGames,
  type GenreSlug,
  type PainBucket,
  type SortKey,
} from "@/data/catalog";
import { useFlip } from "@/motion/use-flip";

const VALID_GENRES = new Set<string>(["all", ...GENRES.map((g) => g.slug)]);
const VALID_PAIN = new Set<string>(["all", "chill", "mid", "hard"]);
const VALID_SORT = new Set<string>(["featured", "az", "newest", "pain"]);

interface LibrarySearch {
  genre: GenreSlug | "all";
  pain: PainBucket | "all";
  sort: SortKey;
  q?: string | undefined;
}

const TITLE = "Library — GameLarp";
const DESCRIPTION =
  "Filter all 60 GameLarp titles by genre, pain level, release year, or alphabetical order.";

export const Route = createFileRoute("/library")({
  validateSearch: (search: Record<string, unknown>): LibrarySearch => {
    const rawGenre = typeof search["genre"] === "string" ? search["genre"] : "all";
    const rawPain = typeof search["pain"] === "string" ? search["pain"] : "all";
    const rawSort = typeof search["sort"] === "string" ? search["sort"] : "featured";
    return {
      genre: (VALID_GENRES.has(rawGenre) ? rawGenre : "all") as GenreSlug | "all",
      pain: (VALID_PAIN.has(rawPain) ? rawPain : "all") as PainBucket | "all",
      sort: (VALID_SORT.has(rawSort) ? rawSort : "featured") as SortKey,
      q: typeof search["q"] === "string" && search["q"].trim() ? search["q"] : undefined,
    };
  },
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LibraryPage,
});

const PAIN_OPTIONS: { value: PainBucket | "all"; label: string }[] = [
  { value: "all", label: "Any pain" },
  { value: "chill", label: "Chill" },
  { value: "mid", label: "Mid" },
  { value: "hard", label: "Hardcore" },
];

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "featured", label: "Featured" },
  { value: "az", label: "A–Z" },
  { value: "newest", label: "Newest" },
  { value: "pain", label: "Most pain" },
];

const GENRE_OPTIONS: { value: GenreSlug | "all"; label: string; count: number }[] = [
  { value: "all", label: "All", count: GAMES.length },
  ...GENRES.map((g) => ({ value: g.slug, label: g.name, count: g.count })),
];

const NO_FILTERS: LibrarySearch = { genre: "all", pain: "all", sort: "featured", q: undefined };

/** In the full shelf every 13th game or so gets a double-width card, to break up the rows. */
const isWide = (index: number) => index % 13 === 2;

function LibraryPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/library" });
  const grid = useRef<HTMLUListElement>(null);
  // Typing filters at once; the address bar follows.
  const [query, setQuery] = useState(search.q ?? "");
  const results = filterAndSortGames({ ...search, q: query });
  const filtered = search.genre !== "all" || search.pain !== "all" || query.trim() !== "";
  const beforeChange = useFlip(grid, results.map((g) => g.slug).join());

  function updateSearch(patch: Partial<LibrarySearch>) {
    beforeChange();
    if ("q" in patch) setQuery(patch.q ?? "");
    void navigate({
      search: (prev) => ({ ...prev, ...patch }),
      replace: true,
      resetScroll: false,
      viewTransition: false,
    });
  }

  return (
    <Page className="library">
      <header className="wrap library-head">
        <h1 className="display" data-split="">
          The library
        </h1>
        <p className="library-count" role="status">
          <b key={results.length}>{results.length}</b> of {GAMES.length} games
        </p>
        <label className="big-search">
          <Search aria-hidden="true" />
          <input
            type="search"
            aria-label="Search the library"
            placeholder="Title, studio or genre"
            value={query}
            onChange={(e) => updateSearch({ q: e.target.value || undefined })}
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => updateSearch({ q: undefined })}
            >
              <X aria-hidden="true" />
            </button>
          )}
        </label>
      </header>

      <div className="filters" role="region" aria-label="Library filters">
        <div className="wrap">
          <Segmented
            label="Genre"
            options={GENRE_OPTIONS}
            value={search.genre}
            onChange={(genre) => updateSearch({ genre })}
          />
          <Segmented
            label="Pain level"
            options={PAIN_OPTIONS}
            value={search.pain}
            onChange={(pain) => updateSearch({ pain })}
          />
          <Segmented
            label="Sort"
            options={SORT_OPTIONS}
            value={search.sort}
            onChange={(sort) => updateSearch({ sort })}
          />
        </div>
      </div>

      <section className="wrap" aria-label="Games">
        {results.length === 0 ? (
          <div className="empty">
            <h2 className="display">Nothing matches</h2>
            <p>
              No game fits that mix of search, genre and pain level. Clear the filters to see all{" "}
              {GAMES.length} again.
            </p>
            <button type="button" className="btn" onClick={() => updateSearch(NO_FILTERS)}>
              Clear filters
            </button>
          </div>
        ) : (
          <ul className="grid" ref={grid} data-cards="">
            {results.map((game, i) => {
              const wide = !filtered && isWide(i);
              return (
                <li key={game.slug} data-flip-id={game.slug} className={wide ? "wide" : undefined}>
                  <GameCard game={game} wide={wide} />
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </Page>
  );
}
