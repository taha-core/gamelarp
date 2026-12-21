/*
 * The display typeface (Anybody) can be set at any width, so every game title is stretched or
 * squeezed to fill the same space: "Stray" goes ultra-wide, "Clair Obscur: Expedition 33" narrow.
 */
export interface FittedTitle {
  lines: string[];
  /** font-stretch, in percent (50 to 150). */
  stretch: number;
  /** Width of the longest line in em at that stretch. */
  em: number;
}

/** Glyph widths measured at 100% stretch, weight 800; they scale in step with the stretch. */
function naturalWidth(text: string): number {
  let em = 0;
  for (const char of text) em += /[iljI':!. ]/.test(char) ? 0.31 : /[mwMW]/.test(char) ? 1.02 : 0.7;
  return em;
}

const ONE_LINE_MAX = 8.6;
const TARGET = 6.6;

export function fitTitle(title: string): FittedTitle {
  let lines = [title];
  if (naturalWidth(title) > ONE_LINE_MAX) {
    const words = title.split(" ");
    let best = Infinity;
    for (let i = 1; i < words.length; i++) {
      const pair = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
      const longest = Math.max(...pair.map(naturalWidth));
      if (longest < best) {
        best = longest;
        lines = pair;
      }
    }
  }
  const natural = Math.max(...lines.map(naturalWidth));
  const stretch = Math.round(Math.min(150, Math.max(56, (TARGET / natural) * 100)));
  return { lines, stretch, em: (natural * stretch) / 100 };
}
