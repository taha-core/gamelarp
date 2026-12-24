import rawAliases from "./aliases.json";
import rawArt from "./art.json";
import rawCatalog from "./catalog.json";
import type { GameFacts } from "./facts";
import { layOver, overlay } from "./overlay";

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

/**
 * The description, store page, requirements, trailer and all but the first screenshot arrive with
 * loadDetails (details.ts). Until then they are missing, whatever the types say.
 */
export interface Game {
  slug: string;
  title: string;
  year: number;
  genres: GenreSlug[];
  tagline: string;
  description: string;
  timeSink: string;
  /** The estimate for doing everything, when somebody entered one. */
  fullTime?: string;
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
  /** Other names to find it by, store facts and trailer of games made or changed on the site. */
  aliases?: string[];
  facts?: GameFacts;
  trailer?: { name: string; hls: string };
  /** The IGDB page some details or pictures came from. */
  igdb?: string;
}

export interface CatalogData {
  /** The opening scene of the home page. */
  featured?: string[];
  /** How many screenshots all games have together. */
  shots?: number;
  /** Home page sections that are left out. */
  hidden?: string[];
  /** Old addresses of games: "old-slug" → "slug". */
  moved?: Record<string, string>;
  freshDrops: string[];
  trending: string[];
  quickPicks: QuickPickGroup[];
  genres: GenreInfo[];
  games: Game[];
}

const { catalog, archived, moved } = layOver(rawCatalog, overlay);
export const CATALOG = catalog;

export const GENRES: readonly GenreInfo[] = CATALOG.genres;
export const GAMES: readonly Game[] = CATALOG.games;
/** Counted at build time: the lists only carry the first one of each game. */
export const TOTAL_SCREENSHOTS =
  CATALOG.shots ?? GAMES.reduce((sum, g) => sum + g.screenshots.length, 0);

/** Archived games are in here as well: a player's history can point at one. */
const GAME_MAP = new Map<string, Game>([...GAMES, ...archived].map((g) => [g.slug, g]));
const ARCHIVED = new Set(archived.map((g) => g.slug));
const GENRE_MAP = new Map<string, GenreInfo>(GENRES.map((g) => [g.slug, g]));

export const GAMES_AZ: readonly Game[] = [...GAMES].sort((a, b) =>
  a.title.replace(/^The\s+/i, "").localeCompare(b.title.replace(/^The\s+/i, "")),
);

/** Also finds a game by an address it used to have. */
export function getGameBySlug(slug: string): Game | undefined {
  return GAME_MAP.get(slug) ?? GAME_MAP.get(moved[slug] ?? "");
}

export const isArchived = (game: Game) => ARCHIVED.has(game.slug);

const PREVIEWED = new Set<string>();
export const isPreviewed = (game: Game) => PREVIEWED.has(game.slug);

/** Shows a draft in this tab only, so that its page can be looked at before it is published. */
export function previewGame(game: Game) {
  PREVIEWED.add(game.slug);
  GAME_MAP.set(game.slug, game);
  SEARCH_TEXT.delete(game.slug);
}

/** What a file next to the catalog knows about a game, which may have been filed under an old address. */
export function filedUnder<T>(records: Record<string, T | undefined>, slug: string): T | undefined {
  if (slug in records) return records[slug];
  const old = Object.keys(moved).find((from) => moved[from] === slug && from in records);
  return old === undefined ? undefined : records[old];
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

/** The banner at full width, for our own art at about half the weight of the original JPG. */
export const heroWebp = (game: Game) =>
  game.heroUrl &&
  (isUpload(game.heroUrl) || isSteam(game.heroUrl)
    ? game.heroUrl
    : game.heroUrl.replace(/\.jpg$/, "-1920.webp"));

/** Most games have their large pictures on Steam's servers, and only small copies here. */
export const isSteam = (url: string) => url.startsWith("https://shared.akamai.steamstatic.com/");

/** Steam's own small copy of a screenshot, for the browser to pick from. */
export const steamShots = (url: string) =>
  isSteam(url) ? `${url.replace(".1920x1080.", ".600x338.")} 600w, ${url} 1920w` : undefined;

/** Uploads come with one small copy (x-s.jpg) instead of the WebP copies made at build time. */
export const isUpload = (url: string) => url.includes("/media/");

/** The page colour for a game: blue for cool art, purple for warm (scripts/make-art.mjs). */
export function getFloor(slug: string): string {
  return filedUnder(rawArt as Record<string, string>, slug) ?? "hsl(250 50% 13%)";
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
  return slugs.map(getGameBySlug).filter((g): g is Game => g !== undefined);
}

/** "~60h" as a number, for progress bars and the pain chart. 0 when nobody knows. */
export function timeSinkHours(game: Game): number {
  return Number(/\d+/.exec(game.timeSink)?.[0] ?? 0);
}

/** All games in five groups, pain level 1 to 5. */
export function gamesByPain(): Game[][] {
  return [1, 2, 3, 4, 5].map((pain) => GAMES.filter((g) => g.pain === pain));
}

/** Highest pain level first, and on a tie the one that keeps it up longest. */
const byPain = (a: Game, b: Game) =>
  b.pain - a.pain || timeSinkHours(b) - timeSinkHours(a) || a.title.localeCompare(b.title);

export function hardestGames(count: number): Game[] {
  return [...GAMES].sort(byPain).slice(0, count);
}

/** Lower case, without accents or punctuation: "Pokémon: Let's Go" and "pokemon lets go" match. */
export const plain = (text: string) =>
  text
    .normalize("NFD")
    .toLowerCase()
    .replace(/[\p{M}™®©'’.]/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export const aliasesOf = (game: Game): string[] =>
  game.aliases ?? filedUnder(rawAliases as Record<string, string[]>, game.slug) ?? [];

/** What a game is searched by, prepared once: the whole catalog on every letter adds up. */
const SEARCH_TEXT = new Map<string, { title: string; aliases: string[]; all: string }>();
function searchText(game: Game) {
  let text = SEARCH_TEXT.get(game.slug);
  if (!text) {
    const title = plain(game.title);
    const aliases = aliasesOf(game).map(plain);
    const studio = plain(`${game.developer} ${game.publisher ?? ""}`);
    const genres = plain(game.genres.map(getGenreLabel).join(" "));
    const all = [title, ...aliases, plain(game.slug), studio, genres].join(" ");
    text = { title, aliases, all };
    SEARCH_TEXT.set(game.slug, text);
  }
  return text;
}

/** Whether a game fits a search by title, other names, studio or genre. */
export function matchesGame(game: Game, query: string): boolean {
  const words = plain(query).split(" ");
  const { all } = searchText(game);
  return words.every((word) => all.includes(word));
}

/** Best title matches first, then other names, then studio, genre and tagline. */
export function searchGames(query: string, games: readonly Game[] = GAMES): Game[] {
  const phrase = plain(query);
  if (!phrase) return [];
  const words = phrase.split(" ");
  const found: { game: Game; rank: number }[] = [];
  for (const game of games) {
    const { title, aliases, all } = searchText(game);
    let rank = 5;
    if (title === phrase || aliases.includes(phrase)) rank = 0;
    else if (title.startsWith(phrase)) rank = 1;
    else if (title.includes(` ${phrase}`)) rank = 2;
    else if (title.includes(phrase)) rank = 3;
    else if (aliases.some((alias) => alias.startsWith(phrase))) rank = 4;
    else {
      const tagline = plain(game.tagline);
      if (!words.every((word) => all.includes(word) || tagline.includes(word))) continue;
    }
    found.push({ game, rank });
  }
  return found.sort((a, b) => a.rank - b.rank).map((f) => f.game);
}

/** The title a search with no results probably meant: one or two letters off, or undefined. */
export function closestTitle(query: string): Game | undefined {
  const wanted = plain(query);
  if (wanted.length < 4) return undefined;
  let best: { game: Game; off: number } | undefined;
  for (const game of GAMES) {
    for (const name of [searchText(game).title, ...searchText(game).aliases]) {
      const off = Math.min(distance(wanted, name), distance(wanted, name.slice(0, wanted.length)));
      if (off <= (wanted.length > 7 ? 2 : 1) && (!best || off < best.off)) best = { game, off };
    }
  }
  return best?.game;
}

/** How many letters to change, add or drop to turn one text into the other. */
function distance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 99;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      const swap = row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1);
      next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, swap));
    }
    row = next;
  }
  return row[b.length]!;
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
    copy.sort(byPain);
  }
  return copy;
}
