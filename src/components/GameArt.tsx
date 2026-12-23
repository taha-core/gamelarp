import type { CSSProperties } from "react";
import { heroWebp, isUpload, type Game } from "@/data/catalog";
import { fitTitle } from "@/lib/fit-title";

const KINDS = {
  cover: { url: (g: Game) => g.coverUrl, copies: [120, 360], width: 600, height: 900 },
  hero: { url: heroWebp, copies: [960], width: 1920, height: 620 },
  shot: { url: (g: Game) => g.screenshots[0] ?? null, copies: [800], width: 1600, height: 900 },
};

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
  const { url, copies, width, height } = KINDS[kind];
  const src = url(game);
  if (!src) return <span className="art-missing">{game.title}</span>;
  const base = src.replace(/(-1920)?\.\w+$/, "");
  const small = isUpload(src)
    ? [`${base}-s.jpg 480w`]
    : copies.map((w) => `${base}-${w}.webp ${w}w`);
  return (
    <img
      src={src}
      srcSet={[...small, `${src} ${width}w`].join(", ")}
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
