import {
  GAMES,
  GENRES,
  filterAndSortGames,
  timeSinkHours,
  type Game,
  type GenreSlug,
  type PainBucket,
} from "@/data/catalog";
import { MODE_LABELS, PLATFORM_LABELS, factsOf, modesOf, platformsOf } from "@/data/facts";
import { pcAnswer, type Pc } from "@/lib/hardware";
import { SORTS, type LibrarySearch, type LibrarySort, type TimeBand } from "@/lib/library-search";

// What the library's address means. Everything here runs over the whole catalog, whatever part of
// it is on screen.

/** The catalog only has whole hours (GameCheck.java). A length nobody knows is 0 and fits none. */
export const TIME_BANDS: Record<TimeBand, { label: string; fits: (hours: number) => boolean }> = {
  evening: { label: "Under 10h", fits: (h) => h > 0 && h < 10 },
  week: { label: "10–24h", fits: (h) => h >= 10 && h < 25 },
  month: { label: "25–59h", fits: (h) => h >= 25 && h < 60 },
  life: { label: "60h+", fits: (h) => h >= 60 },
};

const SORT_LABELS: Record<LibrarySort, string> = {
  featured: "Featured",
  az: "A–Z",
  newest: "Newest",
  pain: "Most pain",
  time: "Shortest first",
  rating: "Best reviewed here",
  price: "Cheapest first",
};

/** Every way to sort that there is data for, and always the one that is on. */
export function sortsFor(search: LibrarySearch, { ratings, prices }: FilterData) {
  const possible = (sort: LibrarySort) =>
    sort === "rating" ? !!ratings : sort === "price" ? !!prices : true;
  return SORTS.filter((sort) => sort === search.sort || possible(sort)).map((value) => ({
    value,
    label: value === "featured" && search.q?.trim() ? "Best match" : SORT_LABELS[value],
  }));
}

export interface Rating {
  average: number;
  count: number;
}
export type Ratings = Record<string, Rating | undefined>;
/** Lowest price now, in the smallest unit of one currency; free games are 0. */
export type Prices = Record<string, { amount: number; free: boolean; cut: number } | undefined>;

export interface FilterData {
  ratings?: Ratings | undefined;
  prices?: Prices | undefined;
  pc?: Pc | null | undefined;
}

const BASE_SORTS = ["featured", "az", "newest", "pain"] as const;

const has = <T>(list: readonly T[], value: T | undefined) =>
  value === undefined || list.includes(value);

export function filterLibrary(search: LibrarySearch, data: FilterData = {}): Game[] {
  const { ratings = {}, prices = {}, pc } = data;
  const { genre, pain, q } = search;
  const sort = BASE_SORTS.find((key) => key === search.sort) ?? "featured";
  const games = filterAndSortGames({ genre, pain, sort, q }).filter((game) => {
    const facts = factsOf(game);
    return (
      (!search.level || game.pain === search.level) &&
      has(platformsOf(game), search.platform) &&
      has(modesOf(game), search.mode) &&
      (!search.pad || facts?.pad === "full") &&
      (!search.cross || facts?.cross === true) &&
      (!search.time || TIME_BANDS[search.time].fits(timeSinkHours(game))) &&
      (!search.from || game.year >= search.from) &&
      (!search.to || game.year <= search.to) &&
      (!search.studio || game.developer === search.studio) &&
      (!search.publisher || game.publisher === search.publisher) &&
      (!search.rating || (ratings[game.slug]?.average ?? 0) >= search.rating) &&
      (!search.pc || (pc != null && pcAnswer(pc, game, search.pc) === "ok")) &&
      (!search.price || priceFits(prices[game.slug], search.price))
    );
  });
  return sortGames(games, search, data);
}

function priceFits(price: Prices[string], wanted: NonNullable<LibrarySearch["price"]>): boolean {
  if (!price) return false;
  if (wanted === "free") return price.free;
  return price.cut > 0;
}

/** The sorts that need more than the catalog; the others are filterAndSortGames's. */
function sortGames(
  games: Game[],
  { sort }: LibrarySearch,
  { ratings = {}, prices = {} }: FilterData,
) {
  const title = (a: Game, b: Game) => a.title.localeCompare(b.title);
  // Without a value a game goes last: "no price known" is not "costs nothing".
  const price = (g: Game) => prices[g.slug]?.amount ?? Infinity;
  const hours = (g: Game) => timeSinkHours(g) || Infinity;
  const compare: Partial<Record<LibrarySearch["sort"], (a: Game, b: Game) => number>> = {
    time: (a, b) => hours(a) - hours(b) || title(a, b),
    rating: (a, b) =>
      (ratings[b.slug]?.average ?? 0) - (ratings[a.slug]?.average ?? 0) ||
      (ratings[b.slug]?.count ?? 0) - (ratings[a.slug]?.count ?? 0) ||
      title(a, b),
    price: (a, b) => (price(a) === price(b) ? title(a, b) : price(a) - price(b)),
  };
  const by = compare[sort];
  return by ? [...games].sort(by) : games;
}

export interface Chip {
  label: string;
  off: Partial<LibrarySearch>;
}

const PAIN_LABELS: Record<PainBucket, string> = { chill: "Chill", mid: "Mid", hard: "Hardcore" };

/** The filters that are on, each with what switches it off again. */
export function chipsFor(search: LibrarySearch): Chip[] {
  const chips: (Chip | false | undefined | "" | 0)[] = [
    !!search.q?.trim() && { label: `“${search.q.trim()}”`, off: { q: undefined } },
    search.genre !== "all" && { label: genreName(search.genre), off: { genre: "all" } },
    search.pain !== "all" && { label: PAIN_LABELS[search.pain], off: { pain: "all" } },
    search.level && { label: `Pain level ${search.level}`, off: { level: undefined } },
    search.platform && { label: PLATFORM_LABELS[search.platform], off: { platform: undefined } },
    search.mode && { label: MODE_LABELS[search.mode], off: { mode: undefined } },
    search.pad && { label: "Full controller support", off: { pad: undefined } },
    search.cross && { label: "Crossplay", off: { cross: undefined } },
    search.time && { label: TIME_BANDS[search.time].label, off: { time: undefined } },
    (search.from || search.to) && {
      label:
        search.from === search.to
          ? String(search.from)
          : `${search.from ?? "Before"}${search.from && search.to ? "–" : search.from ? " and later" : " "}${
              search.to ?? ""
            }`,
      off: { from: undefined, to: undefined },
    },
    search.studio && { label: search.studio, off: { studio: undefined } },
    search.publisher && {
      label: `Published by ${search.publisher}`,
      off: { publisher: undefined },
    },
    search.rating && { label: `${search.rating} stars and up`, off: { rating: undefined } },
    search.pc && {
      label: search.pc === "min" ? "My PC meets the minimum" : "My PC meets the recommended",
      off: { pc: undefined },
    },
    search.price && {
      label: search.price === "free" ? "Free right now" : "On sale",
      off: { price: undefined },
    },
  ];
  return chips.filter((chip): chip is Chip => !!chip);
}

const genreName = (slug: GenreSlug) => GENRES.find((g) => g.slug === slug)?.name ?? slug;

/** Every studio or publisher, most games first. */
function names(pick: (game: Game) => string | null) {
  const counts = new Map<string, number>();
  for (const game of GAMES) {
    const name = pick(game);
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => a[0].localeCompare(b[0]));
}
export const studios = () => names((g) => g.developer);
export const publishers = () => names((g) => g.publisher);
export const years = () => [...new Set(GAMES.map((g) => g.year))].sort((a, b) => b - a);
