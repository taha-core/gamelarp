import { getFloor } from "./catalog";

/** Three colours of a game's art for the background: what fills it, what moves in it, the light. */
export type Palette = readonly [string, string, string];

/** Matched by eye to the art of the opening scenes. */
const PALETTES: Record<string, Palette> = {
  "elden-ring": ["#063c44", "#544d2b", "#1f7480"], // deep teal, muted gold, storm grey
  silksong: ["#3a0a1c", "#a3142e", "#d07a2c"], // black cherry, crimson, warm amber
  "baldurs-gate-3": ["#121c54", "#5a2fa6", "#4fa3bd"], // midnight blue, arcane violet, soft cyan
  "red-dead-redemption-2": ["#560d12", "#c04a16", "#b98a45"], // oxblood, burnt orange, dusty gold
  "dragon-ball-sparking-zero": ["#231a6e", "#1f5fd6", "#7c3fd0"], // deep indigo, electric blue, violet
  stray: ["#0a4a5e", "#d9564a", "#c98a2e"], // petrol blue, neon coral, amber
};

/** GameLarp's own: ink blue, the brand's violet and the blue that answers it. */
export const HOUSE: Palette = ["#1c1552", "#6a35b8", "#3f62c4"];

/** Every other game follows the hue that make-art.mjs read from its cover (art.json). */
export function paletteOf(slug: string | null): Palette {
  if (!slug) return HOUSE;
  const picked = PALETTES[slug];
  if (picked) return picked;
  const hue = Number(/^hsl\((\d+)/.exec(getFloor(slug))?.[1] ?? 250);
  return [
    `hsl(${hue}, 58%, 20%)`,
    `hsl(${(hue + 24) % 360}, 52%, 42%)`,
    `hsl(${(hue + 340) % 360}, 52%, 50%)`,
  ];
}
