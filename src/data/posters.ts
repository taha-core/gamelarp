import type { CSSProperties } from "react";
import { filedUnder, isUpload, type Game } from "./catalog";
import rawCutouts from "./cutouts.json";

/*
 * Art direction for the games that get a scene of their own: the opening of the home page and the
 * top of the game's page. All of it is optional. A game without an entry shows its banner, centred.
 *
 * A scene is two pictures: a background without the character, and the character cut out of the
 * game's own art. scripts/make-art.mjs makes both from the masters in art/ and lists them in
 * cutouts.json. If either doesn't load, the banner is shown instead. See docs/character-art.md.
 */
export type Effect = "embers" | "silk" | "arc" | "dust" | "burst" | "rain";

/**
 * Where a character stands. Height and bottom are in percent of the screen's height, right is of
 * the content's width. Bottom counts from the lower edge of the scene on a wide screen and from the
 * top of the title on a tall one, so -6 there is a slight overlap.
 */
interface Anchor {
  height: number;
  right: number;
  bottom: number;
}

export interface Poster {
  /** Taken from the art: the light behind the subject and the selected thumbnail. */
  accent: string;
  effect: Effect;
  /** For the banner: where its subject is and where it goes on a wide screen, 0 (left) to 1. */
  subject: { inArt: number; onScreen: number };
  /** Moves the banner up by this percentage, for a subject that would stand behind the title. */
  lift?: number;
  /** Which part of the background stays in the picture (object-position). */
  backdrop: { wide: string; narrow: string };
  /**
   * `fade` is how much of the figure sinks into the page, from its lower edge, in percent. `title`
   * is how much of the content's width the title gets on a wide screen: the figure should come over
   * its last letter and no further. `face` is the part a small card shows, from 0 (the figure's
   * left edge) to 1.
   */
  character: { wide: Anchor; narrow: Anchor; fade: number; title: number; face: number };
  /**
   * Loose parts that trail behind the character, back to front: { file: "cape", hangs: "50% 12%" }
   * is character-cape.png, drawn on the same canvas as character.png and attached at that point.
   */
  layers?: { file: string; hangs: string }[];
}

export const POSTERS: Record<string, Poster> = {
  "elden-ring": {
    accent: "oklch(0.8 0.13 80)",
    effect: "embers",
    subject: { inArt: 0.5, onScreen: 0.5 },
    lift: 9,
    backdrop: { wide: "50% 0%", narrow: "49% 0%" },
    character: {
      wide: { height: 82, right: -6, bottom: 5 },
      narrow: { height: 42, right: 0, bottom: -4 },
      fade: 6,
      title: 70,
      face: 0.36,
    },
  },
  silksong: {
    accent: "oklch(0.64 0.23 22)",
    effect: "silk",
    subject: { inArt: 0.61, onScreen: 0.7 },
    backdrop: { wide: "50% 30%", narrow: "62% 30%" },
    character: {
      wide: { height: 72, right: -4, bottom: 12 },
      narrow: { height: 38, right: 2, bottom: -3 },
      fade: 0,
      title: 60,
      face: 0.57,
    },
  },
  "baldurs-gate-3": {
    accent: "oklch(0.7 0.16 295)",
    effect: "arc",
    subject: { inArt: 0.21, onScreen: 0.29 },
    backdrop: { wide: "50% 12%", narrow: "56% 12%" },
    character: {
      wide: { height: 77, right: 1, bottom: 2 },
      narrow: { height: 42, right: 4, bottom: -5 },
      fade: 0,
      title: 66,
      face: 0.46,
    },
  },
  "red-dead-redemption-2": {
    accent: "oklch(0.74 0.17 58)",
    effect: "dust",
    subject: { inArt: 0.69, onScreen: 0.77 },
    backdrop: { wide: "84% 50%", narrow: "73% 50%" },
    character: {
      wide: { height: 86, right: -2, bottom: -4 },
      narrow: { height: 44, right: 4, bottom: -8 },
      fade: 24,
      title: 58,
      face: 0.38,
    },
  },
  "dragon-ball-sparking-zero": {
    accent: "oklch(0.8 0.14 215)",
    effect: "burst",
    subject: { inArt: 0.7, onScreen: 0.76 },
    backdrop: { wide: "50% 20%", narrow: "55% 20%" },
    character: {
      wide: { height: 82, right: -10, bottom: -3 },
      narrow: { height: 40, right: -4, bottom: -8 },
      fade: 22,
      title: 57,
      face: 0.57,
    },
  },
  stray: {
    accent: "oklch(0.8 0.15 72)",
    effect: "rain",
    subject: { inArt: 0.735, onScreen: 0.7 },
    backdrop: { wide: "50% 45%", narrow: "44% 45%" },
    character: {
      wide: { height: 86, right: 0, bottom: -4 },
      narrow: { height: 42, right: 4, bottom: -8 },
      fade: 24,
      title: 65,
      face: 0.66,
    },
  },
};

/** What make-art.mjs knows about a scene: its files and how large they are. */
export interface Cutout {
  /** The figure's address up to the size: "elden-ring/character". */
  src: string;
  /** The size of the large copy, and the width of the small one. */
  width: number;
  height: number;
  small: number;
  /** The names of the loose parts that were drawn with it. */
  layers: string[];
  /** The background: its shape and the widths it comes in ("elden-ring/backdrop-2560"). */
  backdrop: { src: string; width: number; height: number; copies: number[] };
}

export const posterOf = (game: Game): Poster | undefined => filedUnder(POSTERS, game.slug);

/** The two pictures of a game's scene. Without a place in POSTERS there is nowhere to put them. */
export const cutoutOf = (game: Game): Cutout | undefined =>
  posterOf(game) && filedUnder(rawCutouts as Record<string, Cutout>, game.slug);

/** The site can live under a folder (GitHub Pages), which only catalog.json is rewritten for. */
export const cutoutUrl = (src: string, size: "small" | "large" | number) =>
  `${import.meta.env.BASE_URL}images/${src}-${size}.webp`;

const TALL = "(max-aspect-ratio: 1/1)";

/** How wide the background is drawn: it fills the screen's width or 72 to 76% of its height. */
export function backdropSizes({ backdrop: { width, height } }: Cutout): string {
  const ratio = width / height;
  return `${TALL} ${Math.round(60 * ratio)}vh, max(100vw, ${Math.round(76 * ratio)}vh)`;
}

/** How wide the figure is drawn, from its height on the screen. */
export function characterSizes(game: Game, cut: Cutout): string {
  const { wide, narrow } = posterOf(game)!.character;
  const vh = ({ height }: Anchor) => `${Math.round((height * cut.width) / cut.height)}vh`;
  return `${TALL} ${vh(narrow)}, ${vh(wide)}`;
}

/** The colours and positions of a game's scene, for games.css. `cut` is the character, if it shows. */
export function posterStyle(game: Game, cut?: Cutout): CSSProperties {
  const poster = posterOf(game);
  if (!poster) return {};
  const { accent, subject, backdrop, lift = 0 } = poster;
  const style: Record<`--${string}`, string | number> = {
    "--glow": accent,
    // The positions were read off the banner that came with the game, not off somebody's upload.
    ...(cut
      ? { "--at": backdrop.wide, "--at-s": backdrop.narrow }
      : game.heroUrl && !isUpload(game.heroUrl)
        ? { "--in-art": subject.inArt, "--on-screen": subject.onScreen, "--lift": lift }
        : {}),
  };
  return style as CSSProperties;
}

/** The same for a character: where it stands, for games.css. */
export function characterStyle(game: Game, cut: Cutout): CSSProperties {
  const { wide, narrow, fade, face } = posterOf(game)!.character;
  return {
    "--ratio": cut.width / cut.height,
    "--h": wide.height,
    "--right": wide.right,
    "--bottom": wide.bottom,
    "--h-s": narrow.height,
    "--right-s": narrow.right,
    "--bottom-s": narrow.bottom,
    "--fade": `${fade}%`,
    "--face": face,
  } as CSSProperties;
}

/** The title's share of a wide screen, for games.css. All of it when no character stands there. */
export const titleStyle = (game: Game, cut?: Cutout): CSSProperties | undefined =>
  cut && ({ "--room": `${posterOf(game)!.character.title}%` } as CSSProperties);
