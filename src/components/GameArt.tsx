import type { CSSProperties } from "react";
import { heroWebp, type Game } from "@/data/catalog";
import { fitTitle } from "@/lib/fit-title";

const KINDS = {
  cover: { url: (g: Game) => g.coverUrl, small: "-360.webp", at: 360, width: 600, height: 900 },
  hero: {
    url: heroWebp,
    small: "-960.webp",
    at: 960,
    width: 1920,
    height: 620,
  },
  shot: {
    url: (g: Game) => g.screenshots[0] ?? null,
    small: "-800.webp",
    at: 800,
    width: 1600,
    height: 900,
  },
};

/** A game's art with its small WebP copy (scripts/make-art.mjs) for the browser to pick from. */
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
  const { url, small, at, width, height } = KINDS[kind];
  const src = url(game);
  if (!src) return <span className="art-missing">{game.title}</span>;
  return (
    <img
      src={src}
      srcSet={`${src.replace(/(-1920\.webp|\.jpg)$/, small)} ${at}w, ${src} ${width}w`}
      sizes={sizes}
      alt={alt}
      width={width}
      height={height}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      draggable={false}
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
