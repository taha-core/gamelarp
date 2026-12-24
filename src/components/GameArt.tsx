import type { CSSProperties } from "react";
import { heroWebp, isSteam, isUpload, steamShots, type Game } from "@/data/catalog";
import { fitTitle } from "@/lib/fit-title";

const KINDS = {
  cover: { url: (g: Game) => g.coverUrl, copies: [120, 360], width: 600, height: 900 },
  hero: { url: heroWebp, copies: [960], width: 1920, height: 620 },
  // A few games have no screenshot that everybody may see.
  shot: {
    url: (g: Game) => g.screenshots[0] ?? heroWebp(g),
    copies: [800],
    width: 1600,
    height: 900,
  },
};

/** The copies of a picture for the browser to pick from, and the one to use if that doesn't load. */
function copiesOf(game: Game, src: string, { copies, width }: (typeof KINDS)["cover"]) {
  const base = src.replace(/(-1920|-480)?\.\w+$/, "");
  if (isUpload(src)) return { srcSet: `${base}-s.jpg 480w, ${src} ${width}w` };
  // The games with only small pictures here (scripts/split-catalog.ts).
  const own = game.coverUrl?.endsWith("/cover-480.webp")
    ? game.coverUrl.replace("cover-480", "hero-960")
    : undefined;
  if (src === own) return {};
  if (src === game.coverUrl && own) return { srcSet: `${base}-120.webp 120w, ${src} 480w` };
  if (isSteam(src)) {
    const banner = own ? `${own} 960w, ${src} ${width}w` : undefined;
    return { srcSet: src === game.heroUrl ? banner : steamShots(src), spare: own };
  }
  return {
    srcSet: [...copies.map((w) => `${base}-${w}.webp ${w}w`), `${src} ${width}w`].join(", "),
  };
}

/** A game's art with its small WebP copies (scripts/make-art.mjs) for the browser to pick from. */
export function GameArt({
  game,
  kind,
  sizes,
  alt = "",
  eager = false,
}: {
  game: Game;
  kind: keyof typeof KINDS;
  sizes: string;
  alt?: string;
  eager?: boolean;
}) {
  const { width, height } = KINDS[kind];
  const src = KINDS[kind].url(game);
  if (!src) return <span className="art-missing">{game.title}</span>;
  const { srcSet, spare } = copiesOf(game, src, KINDS[kind]);
  return (
    <img
      src={src}
      srcSet={srcSet}
      sizes={sizes}
      alt={alt}
      width={width}
      height={height}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      draggable={false}
      onError={(e) => {
        const img = e.currentTarget;
        if (!spare || img.getAttribute("src") === spare) return;
        img.removeAttribute("srcset");
        img.src = spare;
      }}
    />
  );
}

/** Pain level as a boss health bar. `play` runs the hit animation when it appears. */
export function PainBar({ pain, play = false }: { pain: number; play?: boolean }) {
  return (
    <span
      className={play ? "pain play" : "pain"}
      data-pain={pain}
      role="img"
      aria-label={`Pain level ${pain} out of 5`}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <i key={n} className={n <= pain ? "on" : undefined} style={{ "--n": n } as CSSProperties} />
      ))}
    </span>
  );
}

/** Display text stretched to fill its container. The parent sets the height cap (--cap). */
export function FitTitle({ children }: { children: string }) {
  const { lines, stretch, em } = fitTitle(children);
  return (
    <span
      className="fit"
      data-lines={lines.length}
      style={{ "--stretch": stretch, "--em": em } as CSSProperties}
    >
      {lines.map((line, i) => (
        <span className="fit-line" key={line}>
          {line}
          {i < lines.length - 1 ? " " : null}
        </span>
      ))}
    </span>
  );
}
