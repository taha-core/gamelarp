import type { CSSProperties } from "react";
import { filedUnder, isUpload, type Game } from "./catalog";
import rawFigures from "./figures.json";
import type { Effect } from "./posters";

/**
 * A figure cut out of a game's own art (docs/character-art.md), for the most reviewed games beside
 * the featured ones: figure.webp by itself, for the cards. With a `scene` there are two more, both
 * the size of the banner: front.webp has the figure where it stands and behind.webp the banner
 * without it.
 */
export interface Figure {
  /** The folder its files are in, which stays the same when the game gets another address. */
  folder: string;
  width: number;
  height: number;
  /** The part a small card shows, from 0 (the figure's left edge) to 1. */
  face: number;
  scene?: {
    /** Where the figure is in the banner, from 0 (left) to 1. */
    at: number;
    /** The light behind it, taken from the art. */
    glow: string;
    air: Effect;
  };
}

const FIGURES = rawFigures as Record<string, Figure | undefined>;

export const figureOf = (game: Game) => filedUnder(FIGURES, game.slug);

/** The figure of a game that shows the banner it was cut from, and not somebody's upload. */
export function sceneOf(game: Game) {
  const figure = figureOf(game);
  return figure?.scene && game.heroUrl && !isUpload(game.heroUrl) ? figure : undefined;
}

export const figureUrl = ({ folder }: Figure, file: "figure" | "front" | "behind") =>
  `${import.meta.env.BASE_URL}images/${folder}/${file}.webp`;

/** Keeps the figure in the picture on a phone, and to the right of the title elsewhere (games.css). */
export const sceneStyle = ({ scene }: Figure) =>
  scene
    ? ({ "--glow": scene.glow, "--in-art": scene.at, "--on-screen": 0.72 } as CSSProperties)
    : undefined;

/** The home page's row: whole figures, one or two on each, and not too wide. */
export const CAST = [
  "cyberpunk",
  "terraria",
  "half-life-2",
  "celeste",
  "dark-souls-3",
  "counter-strike-2",
  "black-myth-wukong",
  "satisfactory",
  "rimworld",
  "spider-man-remastered",
  "raft",
  "devil-may-cry-5",
  "borderlands-2",
  "the-sims-4",
  "hunt-showdown-1896",
  "god-of-war",
];
