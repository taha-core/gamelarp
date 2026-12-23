import rawFacts from "./facts.json";
import { filedUnder, type Game } from "./catalog";

// Facts from the store page (scripts/fetch-facts.mjs), apart from the catalog's own text. Pages
// that need them load them; the home page doesn't.

export type PlayMode = "solo" | "coop" | "couch" | "versus";

export const MODE_LABELS: Record<PlayMode, string> = {
  solo: "Solo",
  coop: "Online co-op",
  couch: "Same sofa",
  versus: "Versus",
};

export interface GameFacts {
  /** The app on Steam. */
  app?: number;
  /** The name of the edition the facts are about, when it isn't the game as first released. */
  edition?: string;
  /** "2022-02-24" */
  released?: string;
  modes: PlayMode[];
  /** Controller support on PC: all of the game, or only some of it. */
  pad?: "full" | "some";
  /** Players on different platforms can play together. Missing means the store doesn't say. */
  cross?: true;
  /** Add-ons sold for it. */
  dlc: number;
  /** Their names, when somebody listed them. */
  addons?: string[];
}

const FACTS = rawFacts as unknown as {
  source: string;
  region: string;
  updated: string;
  games: Record<string, GameFacts | undefined>;
};

export const FACTS_SOURCE = {
  name: FACTS.source,
  region: FACTS.region,
  updated: FACTS.updated,
};

export const factsOf = (game: Game): GameFacts | undefined =>
  game.facts ?? filedUnder(FACTS.games, game.slug);

/** How it can be played. Without store facts, what the catalog's "Players" line says. */
export function modesOf(game: Game): PlayMode[] {
  const facts = factsOf(game);
  if (facts?.modes.length) return facts.modes;
  const text = game.players.toLowerCase();
  const modes: PlayMode[] = [];
  if (/^1\b|single|1-/.test(text)) modes.push("solo");
  if (/co-op/.test(text)) modes.push("coop");
  if (/local/.test(text)) modes.push("couch");
  if (/pvp|online \dv\d|online multiplayer|online$|\(online\)/.test(text)) modes.push("versus");
  return modes;
}

export type Platform = "pc" | "playstation" | "xbox" | "switch" | "mac" | "linux" | "mobile";

export const PLATFORM_LABELS: Record<Platform, string> = {
  pc: "PC",
  playstation: "PlayStation",
  xbox: "Xbox",
  switch: "Switch",
  mac: "Mac",
  linux: "Linux",
  mobile: "Phone or tablet",
};

const PLATFORM_WORDS: Record<Platform, RegExp> = {
  pc: /\bPC\b/,
  playstation: /\bPS\d?\b/,
  xbox: /\bXbox\b/,
  switch: /\bSwitch\b/,
  mac: /\bMac\b/,
  linux: /\bLinux\b/,
  mobile: /\b(iOS|Android|mobile)\b/,
};

export const PLATFORMS = Object.keys(PLATFORM_LABELS) as Platform[];

export function platformsOf(game: Game): Platform[] {
  return PLATFORMS.filter((platform) => PLATFORM_WORDS[platform].test(game.platforms));
}
