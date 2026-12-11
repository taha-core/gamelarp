import rawCatalog from "./catalog.json";

export type GenreSlug =
  "action" | "adventure" | "rpg" | "horror" | "racing" | "shooter" | "strategy" | "indie";

export type PainBucket = "chill" | "mid" | "hard";
export type SortKey = "featured" | "az" | "newest" | "pain";
export type VibeOption = "🔥 Peak" | "😭 Emotional" | "💀 Brutal" | "🥱 Mid";

export const VIBE_OPTIONS: readonly VibeOption[] = [
  "🔥 Peak",
  "😭 Emotional",
  "💀 Brutal",
  "🥱 Mid",
];

export interface GenreInfo {
  slug: GenreSlug;
  name: string;
  emoji: string;
  lead: string;
  count: number;
}

export interface QuickPickGroup {
  title: string;
  subtitle: string;
  games: string[];
}

export interface Game {
  slug: string;
  title: string;
  year: number;
  genres: GenreSlug[];
  tagline: string;
  description: string;
  timeSink: string;
  pain: number;
  painBucket: PainBucket;
  players: string;
  developer: string;
  publisher: string | null;
  platforms: string;
  officialUrl: string | null;
  coverUrl: string | null;
  heroUrl: string | null;
  screenshots: string[];
  hue: number | null;
  artEmoji: string | null;
  reqMin: string[] | null;
  reqRec: string[] | null;
  related: string[];
}

interface CatalogData {
  ticker: string[];
  freshDrops: string[];
  trending: string[];
  quickPicks: QuickPickGroup[];
  genres: GenreInfo[];
  games: Game[];
}

export const CATALOG = rawCatalog as CatalogData;

export const GENRES: readonly GenreInfo[] = CATALOG.genres;
export const GAMES: readonly Game[] = CATALOG.games;
export const TOTAL_SCREENSHOTS = GAMES.reduce((sum, g) => sum + g.screenshots.length, 0);

const GAME_MAP = new Map<string, Game>(GAMES.map((g) => [g.slug, g]));
const GENRE_MAP = new Map<string, GenreInfo>(GENRES.map((g) => [g.slug, g]));

export const GAMES_AZ: readonly Game[] = [...GAMES].sort((a, b) =>
  a.title.replace(/^The\s+/i, "").localeCompare(b.title.replace(/^The\s+/i, "")),
);

export function getGameBySlug(slug: string): Game | undefined {
  return GAME_MAP.get(slug);
}

export function getGenreBySlug(slug: string): GenreInfo | undefined {
  return GENRE_MAP.get(slug);
}

export function getGenreLabel(slug: GenreSlug): string {
  return GENRE_MAP.get(slug)?.name ?? slug;
}

export function getGamesByGenre(genre: GenreSlug): Game[] {
  return GAMES.filter((g) => g.genres.includes(genre));
}

export function filterAndSortGames(params: {
  genre: GenreSlug | "all";
  pain: PainBucket | "all";
  sort: SortKey;
}): Game[] {
  const filtered = GAMES.filter((g) => {
    if (params.genre !== "all" && !g.genres.includes(params.genre)) return false;
    if (params.pain !== "all" && g.painBucket !== params.pain) return false;
    return true;
  });

  if (params.sort === "featured") return filtered;

  const copy = [...filtered];
  if (params.sort === "az") {
    copy.sort((a, b) =>
      a.title.replace(/^The\s+/i, "").localeCompare(b.title.replace(/^The\s+/i, "")),
    );
  } else if (params.sort === "newest") {
    copy.sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));
  } else if (params.sort === "pain") {
    copy.sort((a, b) => b.pain - a.pain || a.title.localeCompare(b.title));
  }
  return copy;
}
