import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { GameCard } from "@/components/GameCard";
import {
  GAMES,
  GENRES,
  filterAndSortGames,
  type GenreSlug,
  type PainBucket,
  type SortKey,
} from "@/data/catalog";

const VALID_GENRES = new Set<string>(["all", ...GENRES.map((g) => g.slug)]);
const VALID_PAIN = new Set<string>(["all", "chill", "mid", "hard"]);
const VALID_SORT = new Set<string>(["featured", "az", "newest", "pain"]);

interface LibrarySearch {
  genre: GenreSlug | "all";
  pain: PainBucket | "all";
  sort: SortKey;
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
  { value: "chill", label: "🧸 Chill" },
  { value: "mid", label: "😤 Mid" },
  { value: "hard", label: "💀 Hardcore" },
];

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "featured", label: "Featured" },
  { value: "az", label: "A–Z" },
  { value: "newest", label: "Newest" },
  { value: "pain", label: "Pain ↓" },
];

function LibraryPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/library" });
  const results = filterAndSortGames(search);

  function updateSearch(patch: Partial<LibrarySearch>) {
    void navigate({
      search: (prev) => ({ ...prev, ...patch }),
      replace: true,
    });
  }

  return (
    <>
      <section className="page-head">
        <div className="wrap">
          <span className="sticker">
            {results.length} OF {GAMES.length} GAMES
          </span>
          <h1 className="gl-h1">
            The <span className="hl">library</span>
          </h1>
          <p className="lead">Filter by genre, pain level and sort order.</p>
        </div>
      </section>

      <section className="gl-section">
        <div className="wrap">
          <div className="filters" role="region" aria-label="Library filters">
            <div className="filter-row">
              <small>Genre</small>
              <button
                type="button"
                className="filter-pill"
                aria-pressed={search.genre === "all"}
                onClick={() => updateSearch({ genre: "all" })}
              >
                All
              </button>
              {GENRES.map((g) => (
                <button
                  key={g.slug}
                  type="button"
                  className="filter-pill"
                  aria-pressed={search.genre === g.slug}
                  onClick={() => updateSearch({ genre: g.slug })}
                >
                  {g.emoji} {g.name}
                </button>
              ))}
            </div>

            <div className="filter-row">
              <small>Pain level</small>
              {PAIN_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className="filter-pill"
                  aria-pressed={search.pain === opt.value}
                  onClick={() => updateSearch({ pain: opt.value })}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="filter-row">
              <small>Sort</small>
              {SORT_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className="filter-pill"
                  aria-pressed={search.sort === opt.value}
                  onClick={() => updateSearch({ sort: opt.value })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {results.length === 0 ? (
            <div className="glass empty-state">
              <h2 className="title" style={{ marginBottom: 12 }}>
                No matches <span className="hl">yet</span>
              </h2>
              <p className="muted" style={{ marginBottom: 20 }}>
                No games match that genre + pain level combo. Reset filters to see all{" "}
                {GAMES.length} titles.
              </p>
              <button
                type="button"
                className="btn"
                onClick={() => updateSearch({ genre: "all", pain: "all", sort: "featured" })}
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="grid">
              {results.map((game, i) => (
                <GameCard key={game.slug} game={game} index={i} />
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
