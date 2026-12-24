// The files of a scene. Apart from posters.ts, because that one has to wait for the catalog.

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

/** The site can live under a folder (GitHub Pages), which only catalog.json is rewritten for. */
export const cutoutUrl = (src: string, size: "small" | "large" | number) =>
  `${import.meta.env.BASE_URL}images/${src}-${size}.webp`;

export const TALL = "(max-aspect-ratio: 1/1)";

/** How wide the background is drawn: it fills the screen's width or 72 to 76% of its height. */
export function backdropSizes({ backdrop: { width, height } }: Pick<Cutout, "backdrop">): string {
  const ratio = width / height;
  return `${TALL} ${Math.round(60 * ratio)}vh, max(100vw, ${Math.round(76 * ratio)}vh)`;
}
