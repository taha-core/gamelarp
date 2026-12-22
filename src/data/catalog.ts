import rawArt from "./art.json";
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

/** Catalog text and vibe values carry emoji; the pages show them without. */
export function withoutEmoji(text: string): string {
  return text.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "").trim();
}

/** The banner at full width, at about half the weight of the original JPG. */
export const heroWebp = (game: Game) => game.heroUrl?.replace(/\.jpg$/, "-1920.webp") ?? null;

/** The page colour for a game: blue for cool art, purple for warm (scripts/make-art.mjs). */
export function getFloor(slug: string): string {
  return (rawArt as Record<string, string | undefined>)[slug] ?? "hsl(250 50% 13%)";
}

/** The game whose art stands for a genre. */
const GENRE_FACES: Record<GenreSlug, string> = {
  action: "hi-fi-rush",
  adventure: "zelda",
  rpg: "clair-obscur-expedition-33",
  horror: "resident-evil-2",
  racing: "forza-horizon-5",
  shooter: "doom-eternal",
  strategy: "civilization-vi",
  indie: "celeste",
};

export function getGenreFace(genre: GenreSlug): Game | undefined {
  return GAME_MAP.get(GENRE_FACES[genre]);
}

export function resolveGames(slugs: readonly string[]): Game[] {
  return slugs.map((s) => GAME_MAP.get(s)).filter((g): g is Game => g !== undefined);
}

/** "~60h" as a number, for progress bars and the pain chart. */
export function timeSinkHours(game: Game): number {
  return Number(/\d+/.exec(game.timeSink)?.[0] ?? 0);
}

/** All games in five groups, pain level 1 to 5. */
export function gamesByPain(): Game[][] {
  return [1, 2, 3, 4, 5].map((pain) => GAMES.filter((g) => g.pain === pain));
}

/** The hardest games: highest pain level first, and on a tie the one that keeps it up longest. */
export function hardestGames(count: number): Game[] {
  return [...GAMES]
    .sort(
      (a, b) =>
        b.pain - a.pain || timeSinkHours(b) - timeSinkHours(a) || a.title.localeCompare(b.title),
    )
    .slice(0, count);
}

/** Best title matches first, then games whose developer, genre or tagline matches. */
export function searchGames(query: string): Game[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const phrase = words.join(" ");
  const found: { game: Game; rank: number }[] = [];
  for (const game of GAMES) {
    const title = game.title.toLowerCase();
    const rest = [game.developer, game.tagline, ...game.genres.map(getGenreLabel)].join(" ");
    const all = `${title} ${game.slug.replace(/-/g, " ")} ${rest.toLowerCase()}`;
    if (!words.every((word) => all.includes(word))) continue;
    const inTitle = title.includes(phrase);
    const rank = title.startsWith(phrase) ? 0 : title.includes(` ${phrase}`) ? 1 : inTitle ? 2 : 3;
    found.push({ game, rank });
  }
  return found.sort((a, b) => a.rank - b.rank).map((f) => f.game);
}

export function filterAndSortGames(params: {
  genre: GenreSlug | "all";
  pain: PainBucket | "all";
  sort: SortKey;
  q?: string | undefined;
}): Game[] {
  const pool = params.q?.trim() ? searchGames(params.q) : GAMES;
  const filtered = pool.filter((g) => {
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
