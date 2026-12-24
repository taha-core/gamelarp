import {
  GAMES,
  getGameBySlug,
  getGenreLabel,
  timeSinkHours,
  type Game,
  type GenreSlug,
} from "@/data/catalog";
import { modesOf, platformsOf, type Platform } from "@/data/facts";
import type { Ratings } from "@/lib/filters";
import { pcAnswer, type Pc } from "@/lib/hardware";
import { isFinished, isFull, type LibraryEntry } from "@/lib/library";
import type { Mark } from "@/lib/shelf";

// "What should I play next?". Answers first leave games out (no suggestion ever breaks one), then
// points sort what is left. Everything comes from the catalog, reviews on this site and the
// player's own library; the reason shown is always the thing that gave the most points.

export type Mood = "calm" | "story" | "action" | "think" | "scare" | "hard";
export const MOODS: { value: Mood; label: string; fits: (game: Game) => boolean }[] = [
  { value: "calm", label: "Something calm", fits: (g) => g.pain <= 2 },
  { value: "story", label: "A big adventure", fits: (g) => has(g, "adventure", "rpg") },
  {
    value: "action",
    label: "Fights and speed",
    fits: (g) => has(g, "action", "shooter", "racing"),
  },
  { value: "think", label: "Something to think about", fits: (g) => has(g, "strategy") },
  { value: "scare", label: "A good scare", fits: (g) => has(g, "horror") },
  { value: "hard", label: "Make me suffer", fits: (g) => g.pain >= 4 },
];
const has = (game: Game, ...genres: GenreSlug[]) => genres.some((g) => game.genres.includes(g));

/** Two different things: how long one sitting is, and how long the whole game takes. */
export type Time = "sitting" | "days" | "weeks" | "months";
export const TIMES: { value: Time; label: string; fits: (game: Game) => boolean }[] = [
  { value: "sitting", label: "Short sessions", fits: worksInShortSessions },
  { value: "days", label: "Done in under 10 hours", fits: (g) => between(timeSinkHours(g), 1, 9) },
  { value: "weeks", label: "10 to 40 hours", fits: (g) => between(timeSinkHours(g), 10, 40) },
  { value: "months", label: "More than 40 hours", fits: (g) => timeSinkHours(g) > 40 },
];
const between = (n: number, min: number, max: number) => n >= min && n <= max;

/** Races, matches and runs end within an hour. The catalog doesn't time sessions; its text says so. */
export function worksInShortSessions(game: Game): boolean {
  return (
    game.genres.includes("racing") ||
    /rogue-?li[kt]e|deckbuild|\bruns?\b|\bmatch(es)?\b|\brounds?\b|puzzle/i.test(
      `${game.tagline} ${game.description}`,
    )
  );
}

export type From = "all" | "owned" | "backlog" | "wishlist";
export const FROM: { value: From; label: string }[] = [
  { value: "all", label: "All games" },
  { value: "owned", label: "Games I own" },
  { value: "backlog", label: "My backlog" },
  { value: "wishlist", label: "My wishlist" },
];

export type Company = "solo" | "together";

export interface Answers {
  genres?: GenreSlug[] | undefined;
  mood?: Mood | undefined;
  time?: Time | undefined;
  mode?: Company | undefined;
  pain?: "chill" | "mid" | "hard" | undefined;
  /** One exact pain level, 1 to 5: the home page asks for these. */
  level?: number | undefined;
  platform?: Platform | undefined;
  from?: From | undefined;
  /** Finished games may come back. */
  replays?: boolean | undefined;
  /** Only what the player's PC should run. */
  pc?: boolean | undefined;
}

export interface Player {
  entries: LibraryEntry[];
  marks: Mark[];
  hidden: string[];
  less: string[];
  ratings?: Ratings | undefined;
  pc?: Pc | null | undefined;
}

export interface Pick {
  game: Game;
  reason: string;
  points: number;
}

/** Every game the answers allow. Being played right now, hidden and dropped games are out. */
export function poolFor(answers: Answers, player: Player): Game[] {
  const entries = new Map(player.entries.map((e) => [e.gameSlug, e]));
  const marks = new Map(player.marks.map((m) => [m.gameSlug, m]));
  const hidden = new Set(player.hidden);
  return GAMES.filter((game) => {
    const entry = entries.get(game.slug);
    const mark = marks.get(game.slug);
    if (hidden.has(game.slug)) return false;
    if (entry?.status === "CURRENTLY_PLAYING" || entry?.status === "DROPPED") return false;
    if (entry && isFinished(entry) && !answers.replays) return false;
    if (answers.from === "owned" && !mark?.owned) return false;
    if (answers.from === "backlog" && !(mark?.owned && entry?.status === "PLAN_TO_PLAY"))
      return false;
    if (answers.from === "wishlist" && !mark?.wishlist) return false;
    if (answers.mood && !MOODS.find((m) => m.value === answers.mood)?.fits(game)) return false;
    if (answers.time && !TIMES.find((t) => t.value === answers.time)?.fits(game)) return false;
    if (answers.pain && game.painBucket !== answers.pain) return false;
    if (answers.level && game.pain !== answers.level) return false;
    if (answers.platform && !platformsOf(game).includes(answers.platform)) return false;
    if (answers.mode === "solo" && !modesOf(game).includes("solo")) return false;
    if (answers.mode === "together" && modesOf(game).every((mode) => mode === "solo")) return false;
    if (answers.pc && player.pc) {
      // Too close to call may still run; "can't tell" stays in and says so in its reason.
      if (pcAnswer(player.pc, game, "min") === "short") return false;
    }
    return true;
  });
}

interface Taste {
  genres: Map<GenreSlug, number>;
  finishedIn: Map<GenreSlug, number>;
  /** Average pain level of finished games, once there are three. */
  pain: number | null;
  /** Games the player finished or marked as a favourite, that others can be close to. */
  loved: { game: Game; how: string }[];
}

function tasteOf(answers: Answers, player: Player): Taste {
  const genres = new Map<GenreSlug, number>();
  const finishedIn = new Map<GenreSlug, number>();
  const add = (game: Game, points: number) => {
    for (const g of game.genres) genres.set(g, (genres.get(g) ?? 0) + points);
  };
  const loved: Taste["loved"] = [];
  const finished: Game[] = [];
  for (const mark of player.marks) {
    const game = getGameBySlug(mark.gameSlug);
    if (!game || !mark.favourite) continue;
    add(game, 3);
    loved.push({ game, how: `${game.title} is one of your favourites, and this is close to it` });
  }
  for (const entry of player.entries) {
    const game = getGameBySlug(entry.gameSlug);
    if (!game) continue;
    // Hours count, but a hundred of them not a hundred times as much.
    add(game, Math.log2(1 + entry.hoursPlayed) / 3);
    if (isFinished(entry)) {
      add(game, isFull(entry) ? 3 : 2);
      finished.push(game);
      for (const g of game.genres) finishedIn.set(g, (finishedIn.get(g) ?? 0) + 1);
      loved.push({ game, how: `You finished ${game.title}, and this is close to it` });
    } else if (entry.status === "DROPPED") {
      add(game, -2);
    }
  }
  for (const slug of player.less) {
    const game = getGameBySlug(slug);
    if (game) add(game, -3);
  }
  for (const genre of answers.genres ?? []) genres.set(genre, (genres.get(genre) ?? 0) + 6);
  return {
    genres,
    finishedIn,
    pain: finished.length >= 3 ? finished.reduce((n, g) => n + g.pain, 0) / finished.length : null,
    loved,
  };
}

const lower = (genre: GenreSlug) => (genre === "rpg" ? "RPG" : getGenreLabel(genre).toLowerCase());

/** Scores one game and says why, naming only things that are true for this player. */
function judge(game: Game, taste: Taste, answers: Answers, player: Player): Pick {
  const facts: { points: number; reason: string }[] = [];
  const say = (points: number, reason: string) => facts.push({ points, reason });

  const strongest = Math.max(...taste.genres.values(), 1);
  const genres = [...game.genres].sort(
    (a, b) => (taste.genres.get(b) ?? 0) - (taste.genres.get(a) ?? 0),
  );
  const best = genres[0];
  if (best) {
    const average =
      genres.reduce((sum, g) => sum + (taste.genres.get(g) ?? 0), 0) / genres.length / strongest;
    const count = taste.finishedIn.get(best) ?? 0;
    const reason = answers.genres?.includes(best)
      ? `You said you like ${lower(best)} games`
      : count > 1
        ? `You finished ${count} ${lower(best)} games`
        : "";
    say(average * 4, reason);
  }
  const close = taste.loved.find(
    ({ game: other }) =>
      other.slug !== game.slug &&
      (other.related.includes(game.slug) || game.related.includes(other.slug)),
  );
  if (close) say(3, close.how);
  if (taste.pain !== null) {
    const off = Math.abs(game.pain - taste.pain);
    say(1.5 - off, off < 0.75 ? `Your finished games are mostly around this pain level` : "");
  }
  const entry = player.entries.find((e) => e.gameSlug === game.slug);
  const mark = player.marks.find((m) => m.gameSlug === game.slug);
  if (entry && isFinished(entry)) say(0.5, "You finished it before. Worth another round");
  else if (mark?.owned && entry?.status === "PLAN_TO_PLAY")
    say(2.5, "You own it and still plan to play it");
  else if (mark?.owned && !entry) say(2, "You own it and haven't started it");
  else if (entry?.status === "ON_HOLD") say(1.5, "You put it on hold. Pick it up again");
  else if (mark?.wishlist) say(1.5, "It's on your wishlist");
  const rating = player.ratings?.[game.slug];
  if (rating && rating.average >= 3.5) {
    say(
      (rating.average - 3) * Math.min(1, rating.count / 3),
      `Rated ${rating.average.toFixed(1)} of 5 in ${rating.count} ${rating.count === 1 ? "review" : "reviews"} here`,
    );
  }

  const top = facts.filter((f) => f.reason && f.points > 0).sort((a, b) => b.points - a.points)[0];
  let reason =
    top?.reason ??
    `${game.timeSink} ${game.genres.map(lower).slice(0, 2).join(" and ")}, pain level ${game.pain}`;
  if (answers.pc && player.pc && pcAnswer(player.pc, game, "min") === "unknown") {
    reason += ". Whether your PC runs it isn't clear";
  }
  return { game, reason, points: facts.reduce((sum, f) => sum + f.points, 0) };
}

/** The best few, not six of the same: at most two per studio and three with the same first genre. */
export function suggest(answers: Answers, player: Player, count = 6): Pick[] {
  const taste = tasteOf(answers, player);
  const ranked = poolFor(answers, player)
    .map((game) => judge(game, taste, answers, player))
    // On a tie, the order of the catalog, which starts with the featured games.
    .sort((a, b) => b.points - a.points);
  const studios = new Map<string, number>();
  const genres = new Map<string, number>();
  const picked: Pick[] = [];
  const rest: Pick[] = [];
  for (const pick of ranked) {
    const { developer } = pick.game;
    const genre = pick.game.genres[0] ?? "";
    if ((studios.get(developer) ?? 0) >= 2 || (genres.get(genre) ?? 0) >= 3) {
      rest.push(pick);
      continue;
    }
    studios.set(developer, (studios.get(developer) ?? 0) + 1);
    genres.set(genre, (genres.get(genre) ?? 0) + 1);
    picked.push(pick);
    if (picked.length === count) break;
  }
  // A narrow choice (one genre, one studio) still fills up.
  return [...picked, ...rest].slice(0, count);
}

/** Any game out of a list, but not one of the last few while there are others. */
export function pickRandom<T extends { slug: string }>(
  games: readonly T[],
  recent: readonly string[],
  random = Math.random,
): T | undefined {
  const skip = new Set(recent.slice(0, Math.min(5, games.length - 1)));
  const fresh = games.filter((g) => !skip.has(g.slug));
  return fresh[Math.floor(random() * fresh.length)];
}
