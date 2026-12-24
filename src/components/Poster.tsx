import { memo, useEffect, useRef, useState, type CSSProperties } from "react";
import { GameArt } from "@/components/GameArt";
import type { Game } from "@/data/catalog";
import { characterSizes, characterStyle, posterOf, posterStyle, type Effect } from "@/data/posters";
import { backdropSizes, cutoutUrl, type Cutout } from "@/data/scene-files";
import { figureUrl, sceneStyle, type Figure } from "@/data/figures";

/**
 * The back of a game's scene: its own background, or the banner for a game without a cutout. On
 * every screen the part that matters stays in the picture. A `figure` from the banner is a picture
 * of its own in front of the rest of it. `onLost` is called when one of them doesn't load, so the
 * page can go back to the plain banner.
 */
export function PosterArt({
  game,
  cut,
  figure,
  onLost,
}: {
  game: Game;
  cut?: Cutout | undefined;
  figure?: Figure | undefined;
  onLost: () => void;
}) {
  const [here, setHere] = useState(false);
  const back = cut?.backdrop;
  const banner = { alt: "", width: 1920, height: 620, draggable: false, onError: onLost };
  return (
    <div
      className={cut ? "poster behind" : "poster"}
      style={figure ? sceneStyle(figure) : posterStyle(game, cut)}
    >
      {figure ? (
        <>
          <img src={figureUrl(figure, "behind")} {...banner} />
          <img
            className={here ? "front here" : "front"}
            src={figureUrl(figure, "front")}
            onLoad={() => setHere(true)}
            {...banner}
          />
        </>
      ) : cut && back ? (
        <img
          src={cutoutUrl(back.src, back.width)}
          srcSet={back.copies.map((w) => `${cutoutUrl(back.src, w)} ${w}w`).join(", ")}
          sizes={backdropSizes(cut)}
          alt=""
          width={back.width}
          height={back.height}
          decoding="async"
          draggable={false}
          onError={onLost}
        />
      ) : (
        <GameArt game={game} kind="hero" sizes="max(100vw, 225vh)" eager />
      )}
    </div>
  );
}

/**
 * The character cut out of the game's art, standing in front of the title. `onLost` is called when
 * one of its files doesn't load.
 */
export function Character({
  game,
  cut,
  sizes,
  onLost,
}: {
  game: Game;
  cut: Cutout;
  /** Set where the figure isn't as large as in its scene. */
  sizes?: string;
  onLost: () => void;
}) {
  const image = (src: string, hangs?: string) => (
    <img
      key={src}
      src={cutoutUrl(src, "large")}
      srcSet={`${cutoutUrl(src, "small")} ${cut.small}w, ${cutoutUrl(src, "large")} ${cut.width}w`}
      sizes={sizes ?? characterSizes(game, cut)}
      alt=""
      width={cut.width}
      height={cut.height}
      decoding="async"
      draggable={false}
      onError={onLost}
      className={hangs && "loose"}
      style={hangs ? { transformOrigin: hangs } : undefined}
    />
  );
  const loose = posterOf(game)?.layers?.filter(({ file }) => cut.layers.includes(file)) ?? [];
  return (
    <div className="character" style={characterStyle(game, cut)} aria-hidden="true">
      <div className="character-in">
        {loose.map(({ file, hangs }) => image(`${cut.src}-${file}`, hangs))}
        {image(cut.src)}
      </div>
    </div>
  );
}

/** A game's figure on its card. It loads when somebody points at the card. */
export function CardFigure({ figure, onLost }: { figure: Figure; onLost: () => void }) {
  const ratio = figure.width / figure.height;
  // A group is wider than the card, so it stands lower and the card shows most of it.
  const style = { "--ratio": ratio, "--face": figure.face, "--tall": Math.min(108, 120 / ratio) };
  return (
    <div className="character" style={style as CSSProperties} aria-hidden="true">
      <div className="character-in">
        <img
          src={figureUrl(figure, "figure")}
          alt=""
          width={figure.width}
          height={figure.height}
          decoding="async"
          draggable={false}
          onError={onLost}
        />
      </div>
    </div>
  );
}

const PIECES: Record<Effect, number> = {
  embers: 11,
  silk: 8,
  arc: 0,
  dust: 10,
  burst: 9,
  rain: 16,
};

/** The air in a game's scene. */
export const Atmosphere = memo(function Atmosphere({
  game,
  cut,
  figure,
  live = true,
  paused,
}: {
  game: Game;
  cut?: Cutout | undefined;
  figure?: Figure | undefined;
  live?: boolean;
  paused: boolean;
}) {
  const effect = figure?.scene?.air ?? posterOf(game)?.effect;
  if (!effect) return null;
  const style = figure ? sceneStyle(figure) : posterStyle(game, cut);
  return <Air effect={effect} style={style} live={live} paused={paused} />;
});

/**
 * A pool of light, one low layer and a handful of pieces that drift through it (games.css). The
 * pieces are only there while it is `live`, the scene being shown, and stand still while that is
 * off screen, in a hidden tab or `paused`.
 */
export function Air({
  effect,
  style,
  live,
  paused,
}: {
  effect: Effect;
  style: CSSProperties | undefined;
  live: boolean;
  paused: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(true);

  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => setSeen(entry?.isIntersecting ?? true));
    watcher.observe(ref.current!);
    return () => watcher.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`air ${effect}${live ? " live" : ""}${paused || !seen || !live ? " still" : ""}`}
      style={style}
      aria-hidden="true"
    >
      <b className="air-light" />
      <b className="air-low" />
      {effect === "arc" && (
        <svg viewBox="0 0 100 100">
          <path d="M8 74A48 48 0 1 1 92 74" pathLength={1} />
        </svg>
      )}
      {Array.from({ length: PIECES[effect] }, (_, i) => (
        // Spread by the golden ratio: looks random, and is the same on every visit.
        <i
          key={i}
          style={
            {
              "--n": i,
              "--x": (i * 0.618 + 0.07) % 1,
              "--y": (i * 0.382 + 0.11) % 1,
              "--s": 0.6 + ((i * 0.73) % 1) * 0.7,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
