import type { CSSProperties } from "react";
import { CATALOG, gamesByPain, getGameBySlug, isUpload, type Game } from "./catalog";
import { sceneOf } from "./figures";
import { LINEUP } from "./lineup";
import type { Palette } from "./palettes";

/** The five pain levels as the home page shows them ("Pick your pain"). The games decide which is theirs. */
export interface PainLevel {
  /** Game.pain, 1 to 5. */
  level: number;
  name: string;
  line: string;
  /** Fills the light around the panels, moves in it, and lights it. */
  palette: Palette;
  /** What is lit on the controls; dark text stands on it. */
  tone: string;
  /** What the art sinks into where the text stands. */
  shade: string;
}

export const LEVELS: readonly PainLevel[] = [
  {
    level: 1,
    name: "Chill",
    line: "Kick back. Nobody's judging.",
    palette: ["#06332f", "#1f9f8d", "#5fd3d6"], // deep teal, mint, soft cyan
    tone: "#7df0cd",
    shade: "#03211e",
  },
  {
    level: 2,
    name: "Casual",
    line: "A little challenge never hurt anyone.",
    palette: ["#071b4d", "#1d63f0", "#4aa9f5"], // night blue, electric blue, sky
    tone: "#6cbcff",
    shade: "#040f2c",
  },
  {
    level: 3,
    name: "Balanced",
    line: "The sweet spot between fun and frustration.",
    palette: ["#1d0f52", "#7434ee", "#a07cf5"], // indigo, electric purple, lavender
    tone: "#bd9dff",
    shade: "#110930",
  },
  {
    level: 4,
    name: "Brutal",
    line: "Your patience is about to be tested.",
    palette: ["#3a0b06", "#b9261a", "#e8662a"], // deep red, crimson, burnt orange
    tone: "#ff8a4c",
    shade: "#220604",
  },
  {
    level: 5,
    name: "Nightmare",
    line: "You knew what you were getting into.",
    palette: ["#160305", "#6d0a12", "#b3121b"], // almost black, dark crimson, blood red
    tone: "#ff4d50",
    shade: "#0f0204",
  },
];

/**
 * A game standing in the panel of its level. The pictures of the picked ones are the half of the
 * banner around its figure, at up to twice the size, in two layers: panel-*.webp without the figure
 * and panel-front-*.webp with nothing else (docs/character-art.md).
 */
export interface Featured {
  game: Game;
  /** Where the figure is in the picture, from 0 (left) to 1. */
  at: number;
  /** The folder of the two layers. Without one, the panel shows the game's banner. */
  folder?: string;
  /** The widths there are of each layer. */
  widths: readonly number[];
}

const BOTH = [960, 1600] as const;
/** Banners that only exist at 1920 by 620 have nothing larger to give. */
const SMALL = [960] as const;

/** Picked by eye: art that carries the colours of its level. The first one opens the panel. */
const PICKED: Record<string, { at: number; widths: readonly number[] }> = {
  "two-point-hospital": { at: 0.5, widths: BOTH },
  "no-mans-sky": { at: 0.5, widths: BOTH },
  "sky-children-of-the-light": { at: 0.36, widths: BOTH },
  "slime-rancher": { at: 0.66, widths: BOTH },
  "coral-island": { at: 0.47, widths: BOTH },

  "avatar-frontiers-of-pandora": { at: 0.46, widths: BOTH },
  "subnautica-below-zero": { at: 0.66, widths: BOTH },
  biomutant: { at: 0.6, widths: SMALL },
  warframe: { at: 0.385, widths: SMALL },
  "bioshock-infinite": { at: 0.61, widths: BOTH },

  "last-epoch": { at: 0.5, widths: BOTH },
  "neon-abyss": { at: 0.51, widths: BOTH },
  "ori-and-the-will-of-the-wisps": { at: 0.48, widths: SMALL },
  peak: { at: 0.25, widths: BOTH },
  "animal-well": { at: 0.47, widths: BOTH },

  witchfire: { at: 0.5, widths: BOTH },
  "ready-or-not": { at: 0.53, widths: BOTH },
  "gothic-1-remake": { at: 0.53, widths: BOTH },
  "dead-cells": { at: 0.25, widths: BOTH },
  ultrakill: { at: 0.53, widths: SMALL },

  "mortal-shell-ii": { at: 0.58, widths: BOTH },
  sekiro: { at: 0.5, widths: SMALL },
  sifu: { at: 0.5, widths: BOTH },
  "darkest-dungeon": { at: 0.53, widths: BOTH },
  "pathologic-2": { at: 0.4, widths: SMALL },
};

/** A panel can be turned over at least this often, even after games were archived or changed level. */
const AT_LEAST = 3;

/**
 * The games of one level that its panel shows. Goes by the pain level each game has now and not by
 * the list above, so a game that an administrator moved shows up in its new panel, or not at all.
 */
function featuredOf(games: Game[]): Featured[] {
  const picked = Object.entries(PICKED).flatMap(([folder, scene]): Featured[] => {
    const game = getGameBySlug(folder);
    if (!game || !games.includes(game)) return [];
    // Somebody gave it another banner, and that is what they want to see.
    if (game.heroUrl && isUpload(game.heroUrl)) return [{ game, at: 0.5, widths: [] }];
    return [{ game, folder, ...scene }];
  });
  if (picked.length >= AT_LEAST) return picked;
  const taken = new Set([
    ...picked.map(({ game }) => game.slug),
    ...(CATALOG.featured ?? LINEUP), // these are in the opening scene right above
  ]);
  const others = games
    .filter((game) => game.heroUrl && !taken.has(game.slug))
    .map((game): Featured => ({ game, at: sceneOf(game)?.scene?.at ?? 0.5, widths: [] }));
  return [...picked, ...others].slice(0, AT_LEAST);
}

export const BY_LEVEL = gamesByPain();
export const FEATURED = BY_LEVEL.map(featuredOf);

/** The accent of everything inside. Only where it is used: higher up it would restyle all the panels. */
export const toneOf = (level: number) => ({ "--tone": LEVELS[level - 1]!.tone }) as CSSProperties;

export const panelUrl = (folder: string, layer: "panel" | "panel-front", width: number) =>
  `${import.meta.env.BASE_URL}images/${folder}/${layer}-${width}.webp`;
