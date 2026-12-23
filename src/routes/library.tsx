import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { useDeferredValue, useEffect, useId, useRef, useState } from "react";
import { FilterPanel } from "@/components/FilterPanel";
import { GameGrid } from "@/components/GameGrid";
import { Page } from "@/components/Page";
import { Segmented } from "@/components/Segmented";
import { Sheet } from "@/components/Sheet";
import { GAMES, GENRES, closestTitle, type GenreSlug, type PainBucket } from "@/data/catalog";
import { useFeature } from "@/hooks/use-features";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePc } from "@/hooks/use-pc";
import { usePrices } from "@/hooks/use-prices";
import { chipsFor, filterLibrary } from "@/lib/filters";
import { cleanLibrarySearch, type LibrarySearch, type LibrarySort } from "@/lib/library-search";
import { toPrices } from "@/lib/prices";
import { ratingsQueryOptions } from "@/lib/ratings";
import { useFlip } from "@/motion/use-flip";
import { useStuck } from "@/motion/use-stuck";

const TITLE = "Library — GameLarp";
const DESCRIPTION = `Filter all ${GAMES.length} games by genre and pain level, or sort them by name or release year.`;

export const Route = createFileRoute("/library")({
  validateSearch: cleanLibrarySearch,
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

const PAIN_OPTIONS: { value: PainBucket | "all" | "level"; label: string }[] = [
  { value: "all", label: "Any pain" },
  { value: "chill", label: "Chill" },
  { value: "mid", label: "Mid" },
  { value: "hard", label: "Hardcore" },
];

const SORT_OPTIONS: { value: LibrarySort; label: string }[] = [
  { value: "featured", label: "Featured" },
  { value: "az", label: "A–Z" },
  { value: "newest", label: "Newest" },
  { value: "pain", label: "Most pain" },
];

const GENRE_OPTIONS: { value: GenreSlug | "all"; label: string; count: number }[] = [
  { value: "all", label: "All", count: GAMES.length },
  ...GENRES.map((g) => ({ value: g.slug, label: g.name, count: g.count })),
];

/** In the full shelf every 13th game or so gets a double-width card, to break up the rows. */
const isWide = (index: number) => index % 13 === 2;

function LibraryPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/library" });
  const grid = useRef<HTMLUListElement>(null);
  const field = useRef<HTMLInputElement>(null);
  // Letters show at once and the cards follow; the address bar comes last.
  const [query, setQuery] = useState(search.q ?? "");
  const q = useDeferredValue(query);
  const discovery = useFeature("discovery");
  const { pc } = usePc();
  const { data: ratings } = useQuery({
    ...ratingsQueryOptions,
    enabled: ratingsQueryOptions.enabled === true && discovery,
  });
  const [open, setOpen] = useState(false);
  const narrow = useIsMobile();
  const byPrice = !!search.price || search.sort === "price";
  const { all } = usePrices(open || byPrice);
  const prices = toPrices(all.data);
  const results = filterLibrary({ ...search, q }, { ratings, pc, prices });
  const chips = chipsFor({ ...search, q });
  const filtered = chips.length > 0;
  const more =
    chips.length -
    [search.genre !== "all", search.pain !== "all", search.level, q.trim()].filter(Boolean).length;
  const panel = useId();
  const beforeChange = useFlip(grid, results.map((g) => g.slug).join());
  const toolbar = useStuck<HTMLDivElement>();

  // A link to the library (the menu, quick search) sets the box; while typing, the box leads.
  useEffect(() => {
    if (document.activeElement !== field.current) setQuery(search.q ?? "");
  }, [search.q]);

  function updateSearch(patch: Partial<LibrarySearch>) {
    beforeChange();
    if ("q" in patch) setQuery(patch.q ?? "");
    void navigate({
      // Another list starts from its top again.
      search: (prev) => ({ ...prev, shown: undefined, ...patch }),
      replace: true,
      resetScroll: false,
      viewTransition: false,
    });
  }

  // Everything off, but still sorted the way it was.
  const clear = () => updateSearch({ ...cleanLibrarySearch({}), sort: search.sort });
  const panelBody = (
    <FilterPanel
      search={search}
      onChange={updateSearch}
      rated={!!ratings}
      pc={pc}
      prices={prices && all.data}
    />
  );
  const close = results.length === 0 ? closestTitle(q) : undefined;

  return (
    <Page className="library">
      <header className="wrap library-head">
        <h1 className="display" data-split="">
          The library
        </h1>
        <p className="library-count" role="status">
          <b key={results.length}>{results.length}</b>
          {filtered ? ` of ${GAMES.length} games` : " games"}
        </p>
        <div className="find-row">
          <label className="big-search">
            <Search aria-hidden="true" />
            <input
              ref={field}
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
          {discovery && (
            <button
              type="button"
              className="btn sm ghost filters-more"
              aria-label={more > 0 ? `More filters, ${more} on` : "More filters"}
              aria-expanded={open}
              aria-controls={panel}
              onClick={() => setOpen(!open)}
            >
              <SlidersHorizontal aria-hidden="true" />
              <span>More filters</span>
              {more > 0 && <span className="n">{more}</span>}
            </button>
          )}
        </div>
      </header>

      <div className="filters" ref={toolbar} role="region" aria-label="Library filters">
        <div className="wrap">
          <Segmented
            label="Genre"
            options={GENRE_OPTIONS}
            value={search.genre}
            onChange={(genre) => updateSearch({ genre })}
          />
          <Segmented
            label="Pain level"
            options={
              search.level
                ? [...PAIN_OPTIONS, { value: "level", label: `Level ${search.level}` }]
                : PAIN_OPTIONS
            }
            value={search.level ? "level" : search.pain}
            onChange={(pain) => {
              if (pain !== "level") updateSearch({ pain, level: undefined });
            }}
          />
          <Segmented
            label="Sort"
            options={
              q.trim()
                ? [{ value: "featured", label: "Best match" }, ...SORT_OPTIONS.slice(1)]
                : SORT_OPTIONS
            }
            value={search.sort}
            onChange={(sort) => updateSearch({ sort })}
          />
        </div>
      </div>
      {discovery && (
        <div className="wrap" id={panel}>
          {open && !narrow && panelBody}
          {open && narrow && (
            <Sheet title="More filters" className="drawer" onClose={() => setOpen(false)}>
              {(close) => (
                <>
                  {panelBody}
                  <button type="button" className="btn" onClick={close}>
                    {results.length === 1 ? "Show 1 game" : `Show ${results.length} games`}
                  </button>
                </>
              )}
            </Sheet>
          )}
          {chips.length > 0 && (
            <div className="chips" role="group" aria-label="Filters that are on">
              {chips.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  className="chip"
                  aria-label={`Remove the filter ${chip.label}`}
                  onClick={() => updateSearch(chip.off)}
                >
                  {chip.label}
                  <X aria-hidden="true" />
                </button>
              ))}
              <button type="button" className="btn sm ghost" onClick={() => clear()}>
                Clear all
              </button>
            </div>
          )}
        </div>
      )}

      <section className="wrap" aria-label="Games">
        {results.length === 0 ? (
          <div className="empty">
            <h2 className="display">Nothing matches</h2>
            <p>
              {search.pc && !pc
                ? "That filter needs to know your PC. Fill it in under More filters."
                : search.price && !prices
                  ? all.isFetching
                    ? "Looking up the prices."
                    : "There are no prices here to filter by. Take that filter off to see the games."
                  : `No game fits that mix of search and filters. Clear them to see all ${GAMES.length} again.`}
            </p>
            <div className="btns">
              {close && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => updateSearch({ ...cleanLibrarySearch({}), q: close.title })}
                >
                  Did you mean {close.title}
                </button>
              )}
              <button type="button" className={close ? "btn ghost" : "btn"} onClick={() => clear()}>
                Clear filters
              </button>
            </div>
          </div>
        ) : (
          <GameGrid
            games={results}
            list={grid}
            shown={search.shown}
            onShow={(shown) => {
              void navigate({
                search: (prev) => ({ ...prev, shown }),
                replace: true,
                resetScroll: false,
                viewTransition: false,
              });
            }}
            {...(filtered ? {} : { isWide })}
          />
        )}
      </section>
    </Page>
  );
}
