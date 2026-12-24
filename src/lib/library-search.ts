import { GENRES, type GenreSlug, type PainBucket } from "@/data/catalog";
import type { Platform, PlayMode } from "@/data/facts";

// The library's address. Kept apart from src/lib/filters.ts, which brings the store facts along:
// this part is needed to read a link before the page itself has loaded.

export const SORTS = ["featured", "az", "newest", "pain", "time", "rating", "price"] as const;
export type LibrarySort = (typeof SORTS)[number];
export type TimeBand = "evening" | "week" | "month" | "life";

export interface LibrarySearch {
  genre: GenreSlug | "all";
  pain: PainBucket | "all";
  /** One exact pain level, 1 to 5: a panel of Pick your pain on the home page. */
  level?: number | undefined;
  sort: LibrarySort;
  q?: string | undefined;
  platform?: Platform | undefined;
  mode?: PlayMode | undefined;
  /** Full controller support. */
  pad?: true | undefined;
  cross?: true | undefined;
  time?: TimeBand | undefined;
  from?: number | undefined;
  to?: number | undefined;
  studio?: string | undefined;
  publisher?: string | undefined;
  rating?: number | undefined;
  pc?: "min" | "rec" | undefined;
  price?: "free" | "sale" | undefined;
  /** How many cards were opened with "Show more". */
  shown?: number | undefined;
}

export const NO_FILTERS: LibrarySearch = { genre: "all", pain: "all", sort: "featured" };

const PLATFORMS = ["pc", "playstation", "xbox", "switch", "mac", "linux", "mobile"] as const;
const MODES = ["solo", "coop", "couch", "versus"] as const;
const BANDS = ["evening", "week", "month", "life"] as const;

const oneOf = <T extends string, F>(options: readonly T[], value: unknown, other: F): T | F =>
  options.find((option) => option === value) ?? other;

const between = (value: unknown, min: number, max: number) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : undefined;
};
const text = (value: unknown) =>
  (typeof value === "string" || typeof value === "number") && String(value).trim()
    ? String(value).slice(0, 80)
    : undefined;

/** Reads an address somebody may have typed or shared; what makes no sense is left out. */
export function cleanLibrarySearch(search: Record<string, unknown>): LibrarySearch {
  const genres = GENRES.map((g) => g.slug);
  return {
    genre: oneOf(genres, search["genre"], "all"),
    pain: oneOf(["chill", "mid", "hard"] as const, search["pain"], "all"),
    level: between(search["level"], 1, 5),
    sort: oneOf(SORTS, search["sort"], "featured"),
    q: text(search["q"]),
    platform: oneOf(PLATFORMS, search["platform"], undefined),
    mode: oneOf(MODES, search["mode"], undefined),
    pad: search["pad"] === true || undefined,
    cross: search["cross"] === true || undefined,
    time: oneOf(BANDS, search["time"], undefined),
    from: between(search["from"], 1980, 2100),
    to: between(search["to"], 1980, 2100),
    studio: text(search["studio"]),
    publisher: text(search["publisher"]),
    rating: between(search["rating"], 1, 5),
    pc: oneOf(["min", "rec"] as const, search["pc"], undefined),
    price: oneOf(["free", "sale"] as const, search["price"], undefined),
    shown: between(search["shown"], 61, 5000),
  };
}
