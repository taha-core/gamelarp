import { Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, ArrowUpRight, Lock, Pause, Play } from "lucide-react";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { FitTitle, GameArt, PainBar } from "@/components/GameArt";
import { Air } from "@/components/Poster";
import {
  BY_LEVEL,
  FEATURED,
  LEVELS,
  panelUrl,
  type Featured,
  type PainLevel,
} from "@/data/pain-levels";
import { NO_FILTERS } from "@/lib/library-search";
import { rowLayout, type Place } from "@/lib/pain-row";
import { carryArt } from "@/motion/carry-art";
import { gsap } from "@/motion/core";
import { finePointer, motionOn } from "@/motion/prefs";

/** How long a picture may take to arrive before its game comes on without it. */
const PATIENCE = 4000;
/** A pointer on its way across the row opens nothing. */
const INTENT = 70;

/** Which of its games one panel shows. */
interface Show {
  /** The one that was asked for, and the one on screen: it follows once its art is decoded. */
  wanted: number;
  shown: number;
  /** What has been asked for so far stays, so the old picture is there to fade out. */
  fetched: number[];
  forward: boolean;
}

/** The game each panel was left on, for a visitor who comes back from one of them. */
const left = LEVELS.map(() => 0);

/** The games in the five panels. `turn` moves one along, `lose` drops cut-outs that failed. */
export function useShows() {
  const [shows, setShows] = useState<Show[]>(() =>
    left.map((at) => ({ wanted: at, shown: at, fetched: [at], forward: true })),
  );
  useEffect(() => shows.forEach(({ shown }, i) => (left[i] = shown)), [shows]);
  const [lost, setLost] = useState<string[]>([]);
  const change = useCallback((level: number, edit: (show: Show) => Show) => {
    setShows((all) => all.map((show, i) => (i === level ? edit(show) : show)));
  }, []);
  const turn = useCallback(
    (level: number, step: 1 | -1) =>
      change(level, (show) => {
        const count = FEATURED[level]!.length;
        const wanted = (show.wanted + step + count) % count;
        return { ...show, wanted, forward: step > 0, fetched: add(show.fetched, wanted) };
      }),
    [change],
  );
  const lose = useCallback((slug: string) => setLost((all) => add(all, slug)), []);
  const games = useMemo(
    () =>
      FEATURED.map((scenes) =>
        scenes.map(({ folder, ...scene }) =>
          folder && !lost.includes(scene.game.slug) ? { ...scene, folder } : scene,
        ),
      ),
    [lost],
  );
  return { shows, change, turn, lose, games };
}
export type Shows = ReturnType<typeof useShows>;

const add = <T,>(list: T[], item: T) => (list.includes(item) ? list : [...list, item]);

/** Brings on the game that was asked for once its pictures can be drawn, then fetches the next one. */
function useTurning(root: { current: HTMLElement | null }, open: number, shows: Shows) {
  const { change } = shows;
  const { wanted, shown } = shows.shows[open]!;
  useEffect(() => {
    if (wanted === shown) {
      const count = FEATURED[open]!.length;
      const timer = window.setTimeout(
        () => change(open, (s) => ({ ...s, fetched: add(s.fetched, (wanted + 1) % count) })),
        900,
      );
      return () => window.clearTimeout(timer);
    }
    let dropped = false;
    const pictures = root.current!.querySelectorAll<HTMLImageElement>(
      `[data-level="${open + 1}"] [data-at="${wanted}"] img`,
    );
    const waited = new Promise((resolve) => window.setTimeout(resolve, PATIENCE));
    const decoded = Promise.allSettled([...pictures].map((img) => img.decode()));
    void Promise.race([decoded, waited]).then(() => {
      if (!dropped) change(open, (s) => ({ ...s, shown: wanted }));
    });
    return () => {
      dropped = true;
    };
  }, [root, open, wanted, shown, change]);
}

/** One layer of a panel's art: the scenery, or the figures in front of it. */
const Layer = memo(function Layer({
  games,
  show,
  layer,
  sizes,
  art,
  onLost,
}: {
  games: Featured[];
  show: Show;
  layer: "panel" | "panel-front";
  sizes: string;
  /** On a phone this is what grows into the game page's banner. */
  art?: string | undefined;
  onLost: (slug: string) => void;
}) {
  return (
    <div className={layer === "panel" ? "hurt-cam" : "hurt-cam near"} data-art={art}>
      {show.fetched.map((i) => {
        const scene = games[i];
        if (!scene) return null; // a level without any games
        const { game, at, folder, widths } = scene;
        if (!folder && layer === "panel-front") return null;
        return (
          <div
            key={game.slug}
            className={i === show.shown ? "hurt-art on" : "hurt-art"}
            data-at={i}
            style={{ "--at": at } as CSSProperties}
          >
            {folder ? (
              <img
                src={panelUrl(folder, layer, widths[0]!)}
                srcSet={widths.map((w) => `${panelUrl(folder, layer, w)} ${w}w`).join(", ")}
                sizes={sizes}
                alt=""
                width={960}
                height={620}
                loading="lazy"
                decoding="async"
                draggable={false}
                // It fades in when all of it is there, or a slow line would draw half a figure.
                style={{ opacity: 0 }}
                onLoad={(e) => (e.currentTarget.style.opacity = "")}
                onError={() => onLost(game.slug)}
              />
            ) : (
              <GameArt game={game} kind="hero" sizes="1920px" />
            )}
          </div>
        );
      })}
    </div>
  );
});

const number = (level: number) => String(level).padStart(2, "0");
const lightOf = ({ tone, shade }: PainLevel) =>
  ({ "--lit": tone, "--shade": shade }) as CSSProperties;

/** What an open panel says and does. The phone's cards have the same. */
const Open = memo(function Open({
  level,
  open,
  show,
  games,
  playing,
  locked,
  onTurn,
  onPlay,
}: {
  level: number;
  open: boolean;
  show: Show;
  games: Featured[];
  playing: boolean;
  locked: boolean;
  onTurn: (level: number, step: 1 | -1) => void;
  onPlay: (playing: boolean) => void;
}) {
  const { name, line } = LEVELS[level]!;
  const count = BY_LEVEL[level]!.length;
  const game = games[show.wanted]?.game;
  return (
    <div className="hurt-open" inert={!open}>
      {locked && (
        <p className="hurt-lock">
          <Lock aria-hidden="true" />
          Locked in
        </p>
      )}
      <h3 className="hurt-name">
        <FitTitle>{name.toUpperCase()}</FitTitle>
      </h3>
      <p className="hurt-line">{line}</p>
      <div className="hurt-facts">
        <PainBar pain={level + 1} play={open} />
        <p>
          <b>{count}</b> {count === 1 ? "game" : "games"}
        </p>
        <Link className="btn" to="/library" search={{ ...NO_FILTERS, level: level + 1 }}>
          Explore games
          <ArrowRight aria-hidden="true" />
        </Link>
      </div>
      {game && (
        <div className="hurt-now">
          <div className="hurt-dots" aria-hidden="true">
            {games.map((scene, i) => (
              <i key={scene.game.slug} className={i < show.wanted ? "done" : undefined}>
                {i === show.wanted && (
                  <b
                    // The clock: when it is full, the next game comes on (home/pain.css).
                    className={open && playing && games.length > 1 ? "running" : undefined}
                    onAnimationEnd={() => onTurn(level, 1)}
                  />
                )}
              </i>
            ))}
          </div>
          <button
            type="button"
            className="icon-btn sm"
            aria-label={`Previous ${name.toLowerCase()} game`}
            onClick={() => onTurn(level, -1)}
          >
            <ArrowLeft aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-btn sm"
            aria-label={`Next ${name.toLowerCase()} game`}
            onClick={() => onTurn(level, 1)}
          >
            <ArrowRight aria-hidden="true" />
          </button>
          <Swap text={game.title} back={!show.forward} quiet={playing} />
          <Link
            className="btn sm ghost"
            to="/games/$slug"
            params={{ slug: game.slug }}
            onClick={(e) => carryArt(e.currentTarget, game.slug)}
          >
            View game
            <ArrowUpRight aria-hidden="true" />
          </Link>
          {motionOn && (
            <button
              type="button"
              className="icon-btn sm"
              aria-label={playing ? "Stop changing games" : "Keep changing games"}
              onClick={() => onPlay(!playing)}
            >
              {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
            </button>
          )}
        </div>
      )}
    </div>
  );
});

/** A line of text that is pushed out by the next one. */
function Swap({ text, back, quiet }: { text: string; back: boolean; quiet: boolean }) {
  const [pair, setPair] = useState({ now: text, was: "" });
  if (text !== pair.now) setPair({ now: text, was: pair.now });
  return (
    <p
      className={back ? "hurt-game back" : "hurt-game"}
      // Read out when somebody turns the pages, and not every few seconds.
      aria-live={quiet ? "off" : "polite"}
    >
      <span key={pair.now} className={pair.was ? "in" : undefined}>
        {pair.now}
      </span>
      {pair.was && (
        <span key={`${pair.was} leaves`} className="out" aria-hidden="true">
          {pair.was}
        </span>
      )}
    </p>
  );
}

export interface PanelsProps {
  /** 0 to 4. */
  open: number;
  locked: boolean;
  shows: Shows;
  playing: boolean;
  onPlay: (playing: boolean) => void;
  /** `lock` when somebody clicked, and not only pointed. */
  onOpen: (level: number, lock: boolean) => void;
  /** The moving air, which belongs between the scenery and the figures. */
  children?: ReactNode;
}

/** The space of one panel. Two frames cut it to size, so nothing in it is ever squeezed or redrawn. */
function Slot({
  level,
  place,
  open,
  peek,
  art,
  children,
}: {
  level: number;
  place: Place;
  open: boolean;
  peek: boolean;
  /** What grows into the game page's banner when somebody goes there. */
  art: string | undefined;
  children: ReactNode;
}) {
  return (
    <div
      className="hurt-slot"
      data-level={level + 1}
      data-open={open ? "" : undefined}
      data-peek={peek ? "" : undefined}
      data-art={art}
      style={
        {
          ...lightOf(LEVELS[level]!),
          "--from": place.from,
          "--share": place.share,
        } as CSSProperties
      }
    >
      <div className="hurt-pane">
        <div className="hurt-hold">{children}</div>
      </div>
    </div>
  );
}

/** What follows the pointer in a panel: how far, in pixels, and how much it turns, in degrees. */
const DEPTHS = [
  { on: ".hurt-cam:not(.near)", x: 12, y: 6, turn: 0 },
  { on: ".hurt-no > span", x: 22, y: 10, turn: 0 },
  { on: ".hurt-cam.near", x: 34, y: 12, turn: 2.4 },
];

/**
 * The scenery, the number and the figures follow the pointer, each as far as it is near. Only in the
 * open panel, because one in layers takes far longer to draw than a flat one. The numbers are GSAP's
 * and the transforms are written here: reading them back from the page first would hold it up.
 */
function useParallax(root: { current: HTMLElement | null }, open: number) {
  const hand = useRef({ x: 0, y: 0 });
  /** How much of it each panel gets: all of it when it is open, and none once it has closed. */
  const part = useRef(LEVELS.map((_, i) => Number(i === open)));
  const place = useRef(() => {});

  useEffect(() => {
    if (!motionOn || !finePointer) return;
    const el = root.current!;
    const panels = LEVELS.map(({ level }) =>
      DEPTHS.map(({ on, ...depth }) => ({
        ...depth,
        el: el.querySelector<HTMLElement>(`[data-level="${level}"] ${on}`)!,
      })),
    );
    const flat = panels.map(() => true);
    place.current = () => {
      const { x: px, y: py } = hand.current;
      panels.forEach((layers, i) => {
        const much = part.current[i]!;
        if (!much && flat[i]) return;
        flat[i] = !much;
        for (const { el, x, y, turn } of layers) {
          el.style.transform = much
            ? `perspective(1100px) translate3d(${-px * x * much}px, ${-py * y * much}px, 0)` +
              (turn ? ` rotateX(${-py * turn * much}deg) rotateY(${px * turn * much}deg)` : "")
            : "";
        }
      });
    };
    const follow = (x: number, y: number) =>
      gsap.to(hand.current, {
        x,
        y,
        duration: 0.8,
        ease: "power3.out",
        overwrite: true,
        onUpdate: place.current,
      });
    const onMove = (e: globalThis.PointerEvent) => {
      const box = el.getBoundingClientRect();
      follow(
        ((e.clientX - box.left) / box.width - 0.5) * 2,
        ((e.clientY - box.top) / box.height - 0.5) * 2,
      );
    };
    const onLeave = () => follow(0, 0);
    el.addEventListener("pointermove", onMove, { passive: true });
    el.addEventListener("pointerleave", onLeave);
    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      gsap.killTweensOf(hand.current);
      place.current = () => {};
    };
  }, [root]);

  useEffect(() => {
    const change = gsap.to(part.current, {
      endArray: LEVELS.map((_, i) => Number(i === open)),
      duration: 0.5,
      ease: "power3.out",
      overwrite: true,
      onUpdate: () => place.current(),
    });
    return () => void change.kill();
  }, [open]);
}

/**
 * Five panels across a wide screen. Pointing at one opens it; a click locks it, and after that the
 * others only lean open under the pointer until one of them is clicked. In three rows of five: the
 * scenery, the figures, the words. The one canvas of the section lies between the first two.
 */
export function PanelRow({ open, locked, shows, playing, onPlay, onOpen, children }: PanelsProps) {
  const root = useRef<HTMLDivElement>(null);
  const [peek, setPeek] = useState<number | null>(null);
  const timer = useRef(0);
  const places = rowLayout(open, peek);
  useTurning(root, open, shows);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const levelAt = (e: PointerEvent) => {
    const li = (e.target as Element).closest<HTMLElement>(".hurt-copies > li");
    return li ? Number(li.dataset["level"]) - 1 : null;
  };
  function point(e: PointerEvent) {
    if (e.pointerType !== "mouse") return;
    const at = levelAt(e);
    if (at === null) return;
    window.clearTimeout(timer.current);
    if (locked) return setPeek(at === open ? null : at);
    if (at !== open) timer.current = window.setTimeout(() => onOpen(at, false), INTENT);
  }
  function leave() {
    window.clearTimeout(timer.current);
    setPeek(null);
  }
  function choose(level: number) {
    window.clearTimeout(timer.current);
    setPeek(null);
    onOpen(level, true);
  }
  /** The arrow keys go from panel to panel, as in any menu of levels. */
  function walk(e: KeyboardEvent<HTMLElement>) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step || !(e.target as Element).matches(".hurt-pick")) return;
    e.preventDefault();
    const next = Math.min(LEVELS.length - 1, Math.max(0, open + step));
    choose(next);
    e.currentTarget.querySelectorAll<HTMLElement>(".hurt-pick")[next]?.focus();
  }

  useParallax(root, open);

  const art = shows.games[open]![shows.shows[open]!.shown]?.game.slug;
  const slots = (inside: (level: number) => ReactNode, back = false) =>
    LEVELS.map((_, i) => (
      <Slot
        key={i}
        level={i}
        place={places[i]!}
        open={i === open}
        peek={i === peek}
        art={back && i === open ? art : undefined}
      >
        {inside(i)}
      </Slot>
    ));
  // An art box is 1.67 times as wide as the row is tall, and never narrower than the open panel.
  const sizes = "max(100svh, 48vw)";
  return (
    <div ref={root} className="hurt-row" onPointerOver={point} onPointerLeave={leave}>
      <div className="hurt-backs" aria-hidden="true">
        {slots(
          (i) => (
            <>
              <Layer
                games={shows.games[i]!}
                show={shows.shows[i]!}
                layer="panel"
                sizes={sizes}
                onLost={shows.lose}
              />
              <span className="hurt-dim" />
            </>
          ),
          true,
        )}
      </div>
      {children}
      <div className="hurt-fronts" aria-hidden="true">
        {slots((i) => (
          <>
            <span className="hurt-no">
              <span>{number(i + 1)}</span>
            </span>
            <Layer
              games={shows.games[i]!}
              show={shows.shows[i]!}
              layer="panel-front"
              sizes={sizes}
              onLost={shows.lose}
            />
            <span className="hurt-scrim" />
          </>
        ))}
      </div>
      <ol className="hurt-copies" onKeyDown={walk}>
        {LEVELS.map((level, i) => {
          const { name } = level;
          const count = BY_LEVEL[i]!.length;
          return (
            <li
              key={name}
              data-level={i + 1}
              data-open={i === open ? "" : undefined}
              style={{ ...lightOf(level), "--from": places[i]!.from } as CSSProperties}
            >
              <button
                type="button"
                className="hurt-pick"
                style={{ "--share": places[i]!.share } as CSSProperties}
                aria-pressed={i === open}
                aria-label={`Level ${i + 1}, ${name}, ${count} games`}
                onClick={() => choose(i)}
              >
                <span className="hurt-mark" aria-hidden="true">
                  {number(i + 1)}
                </span>
                <span className="hurt-label">
                  <strong>{name}</strong>
                  <span>{count} games</span>
                  <PainBar pain={i + 1} />
                </span>
              </button>
              <Open
                level={i}
                open={i === open}
                show={shows.shows[i]!}
                games={shows.games[i]!}
                playing={playing}
                locked={locked && i === open}
                onTurn={shows.turn}
                onPlay={onPlay}
              />
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** The phone's share of PainAir: a few flecks in plain CSS (games.css). */
const AIR = ["silk", "dust", "embers", "embers", "embers"] as const;

/**
 * The same five on a phone: one large card at a time that is swiped to the next, with the edges of
 * its neighbours in view. The browser does the scrolling; the level follows the card in the middle.
 */
export function PanelDeck({ open, shows, playing, onPlay, onOpen }: PanelsProps) {
  const root = useRef<HTMLOListElement>(null);
  /** The card a button or the meter is scrolling to: the ones it passes don't count. */
  const going = useRef<number | null>(null);
  const first = useRef(true);
  useTurning(root, open, shows);

  /**
   * The others are out of sight, and their art is a lot to load on a phone. For the same reason only
   * the sharpest phones get the large files (`sizes`), and only of the figures: the scenery is soft.
   */
  const near = (i: number) => Math.abs(i - open) < 2;
  const cardAt = (el: HTMLElement) => {
    const step = (el.scrollWidth - el.clientWidth) / (LEVELS.length - 1);
    return step > 0 ? Math.round(el.scrollLeft / step) : open;
  };
  useLayoutEffect(() => {
    const el = root.current!;
    const jump = first.current || !motionOn;
    first.current = false;
    const left = ((el.scrollWidth - el.clientWidth) / (LEVELS.length - 1)) * open;
    if (Math.abs(el.scrollLeft - left) < 2) return;
    going.current = open;
    el.scrollTo({ left, behavior: jump ? "instant" : "smooth" });
  }, [open]);

  return (
    <ol
      ref={root}
      className="hurt-deck"
      onScroll={(e) => {
        const at = cardAt(e.currentTarget);
        if (going.current !== null) {
          if (at === going.current) going.current = null;
          return;
        }
        if (at !== open) onOpen(at, true);
      }}
      // A finger or a wheel on the cards takes over from whatever was scrolling them.
      onPointerDown={() => (going.current = null)}
      onWheel={() => (going.current = null)}
    >
      {LEVELS.map((level, i) => (
        <li
          key={level.name}
          data-level={i + 1}
          data-open={i === open ? "" : undefined}
          aria-label={`Level ${i + 1}, ${level.name}`}
          style={lightOf(level)}
        >
          {near(i) && (
            <Layer
              games={shows.games[i]!}
              show={shows.shows[i]!}
              layer="panel"
              sizes="(min-width: 600px) 640px, 320px"
              art={i === open ? shows.games[i]![shows.shows[i]!.shown]?.game.slug : undefined}
              onLost={shows.lose}
            />
          )}
          {motionOn && (
            <Air
              effect={AIR[i]!}
              style={{ "--glow": level.tone } as CSSProperties}
              live={i === open}
              paused={false}
            />
          )}
          <span className="hurt-no" aria-hidden="true">
            <span>{number(i + 1)}</span>
          </span>
          {near(i) && (
            <Layer
              games={shows.games[i]!}
              show={shows.shows[i]!}
              layer="panel-front"
              sizes="(min-width: 600px) 640px, 400px"
              onLost={shows.lose}
            />
          )}
          <span className="hurt-scrim" />
          <Open
            level={i}
            open={i === open}
            show={shows.shows[i]!}
            games={shows.games[i]!}
            playing={playing}
            locked={false}
            onTurn={shows.turn}
            onPlay={onPlay}
          />
        </li>
      ))}
    </ol>
  );
}
