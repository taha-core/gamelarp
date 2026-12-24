import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Dices, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { GameArt, PainBar } from "@/components/GameArt";
import { LibraryControl } from "@/components/LibraryControl";
import { getGenreLabel, type Game } from "@/data/catalog";
import { sceneOf } from "@/data/figures";
import { BY_LEVEL, LEVELS, toneOf } from "@/data/pain-levels";
import { pickRandom } from "@/lib/picks";
import { carryArt } from "@/motion/carry-art";
import { gsap } from "@/motion/core";
import { motionOn } from "@/motion/prefs";

/** Covers that run past before the drawn one stops, and after it so the row doesn't end there. */
const BEFORE = 9;
const AFTER = 3;
/** The covers may take this long to arrive. Whatever is missing by then runs past empty. */
const PATIENCE = 3000;

/** The last games that were drawn, newest first, for as long as the page is open. */
let drawn: string[] = [];

interface Roll {
  game: Game;
  strip: Game[];
}

function roll(level: number): Roll | null {
  const games = BY_LEVEL[level - 1]!;
  const game = pickRandom(games, drawn);
  if (!game) return null;
  drawn = [game.slug, ...drawn.filter((slug) => slug !== game.slug)].slice(0, 8);
  const strip: Game[] = [];
  for (let i = 0; i < BEFORE + AFTER; i++) {
    const next = pickRandom(games, [game.slug, ...strip.map((g) => g.slug).reverse()]);
    strip.push(next ?? game);
  }
  strip.splice(BEFORE, 0, game);
  return { game, strip };
}

/**
 * Test my luck: a handful of covers run past and one of the level's games stays. It takes the place
 * of the panels, and gives it back on Escape or with the cross. With motion off the game is there
 * at once.
 */
export function PainLuck({
  level,
  turn,
  onAgain,
  onClose,
}: {
  level: number;
  /** Goes up by one for every draw. */
  turn: number;
  onAgain: () => void;
  onClose: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => roll(level));
  const [open, setOpen] = useState(!motionOn);
  const title = useRef<HTMLHeadingElement>(null);

  // Drawn again, or another level was chosen while this is open.
  const last = useRef({ level, turn });
  useEffect(() => {
    if (last.current.level === level && last.current.turn === turn) return;
    last.current = { level, turn };
    setOpen(!motionOn);
    setNow(roll(level));
  }, [level, turn]);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !now || !motionOn) return;
    const covers = [...el.querySelectorAll<HTMLElement>(".luck-strip li")];
    const strip = el.querySelector<HTMLElement>(".luck-strip")!;
    const winner = covers[BEFORE]!;
    const game = el.querySelector<HTMLElement>(".luck-game")!;
    const seat = el.querySelector<HTMLElement>(".luck-cover")!;
    const step = winner.offsetWidth * 1.06;
    const place = { at: 0 };
    /** The covers stand in a line and turn to the front one by one as they pass the middle. */
    const lay = () => {
      covers.forEach((cover, i) => {
        const off = i - place.at;
        const near = Math.exp(-off * off * 1.1);
        cover.style.transform = `translateX(${off * step}px) scale(${0.78 + near * 0.3}) rotateY(${Math.max(-1, Math.min(1, off)) * -28}deg)`;
        cover.style.opacity = String(Math.max(0, 1 - Math.abs(off) * 0.24));
        cover.style.zIndex = String(50 - Math.round(Math.abs(off) * 2));
      });
    };
    lay();
    const timeline = gsap.timeline({ paused: true });
    timeline
      .fromTo(strip, { autoAlpha: 0, scale: 0.94 }, { autoAlpha: 1, scale: 1, duration: 0.25 }, 0)
      // Fast at once, then slower and slower, and a little too far before it settles.
      .to(place, { at: BEFORE + 0.16, duration: 1.45, ease: "power4.out", onUpdate: lay }, 0)
      .to(place, { at: BEFORE, duration: 0.24, ease: "power2.inOut", onUpdate: lay }, 1.28)
      .to(
        covers.filter((cover) => cover !== winner),
        { opacity: 0, duration: 0.2, ease: "power1.in" },
        1.5,
      )
      .add(() => setOpen(true), 1.56)
      // The drawn cover goes to its place next to the title, which was empty until now.
      .set(seat, { opacity: 0 }, 0)
      .to(
        winner,
        {
          x: () => game.offsetLeft + seat.offsetLeft + (seat.offsetWidth - el.offsetWidth) / 2,
          y: () => game.offsetTop + seat.offsetTop + (seat.offsetHeight - el.offsetHeight) / 2,
          scale: () => seat.offsetWidth / winner.offsetWidth,
          duration: 0.6,
          ease: "power3.inOut",
        },
        1.56,
      )
      .set(seat, { opacity: 1 })
      .set(winner, { autoAlpha: 0 });

    let dropped = false;
    const waited = new Promise((resolve) => window.setTimeout(resolve, PATIENCE));
    const ready = Promise.allSettled(
      [...el.querySelectorAll<HTMLImageElement>(".luck-strip img")].map((img) => img.decode()),
    );
    void Promise.race([ready, waited]).then(() => {
      if (dropped) return;
      el.dataset["drawing"] = "";
      timeline.play();
    });
    return () => {
      dropped = true;
      timeline.kill();
      delete el.dataset["drawing"];
    };
  }, [now]);

  // The game is announced, and the keyboard is on it.
  useEffect(() => {
    if (open) title.current?.focus({ preventScroll: true });
  }, [open, now]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // An open menu or dialog takes the key for itself.
      if (e.key !== "Escape" || document.querySelector("dialog[open], [role='menu']")) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!now) return null;
  const { game, strip } = now;
  return (
    <div
      ref={root}
      className="luck"
      role="group"
      aria-label="Test my luck"
      data-open={open ? "" : undefined}
      data-art-holder=""
      style={{ ...toneOf(level), "--deep": LEVELS[level - 1]!.palette[0] } as CSSProperties}
    >
      <div
        className="luck-art"
        data-art={open ? game.slug : undefined}
        style={{ "--at": sceneOf(game)?.scene?.at } as CSSProperties}
        aria-hidden="true"
      >
        {/* Asked for right away, so it is there when the covers stop. */}
        <GameArt key={game.slug} game={game} kind="hero" sizes="100vw" eager />
      </div>
      <span className="luck-shade" />
      <p className="luck-wait" role="status">
        {open ? "" : `Drawing one of ${BY_LEVEL[level - 1]!.length} games`}
      </p>
      {motionOn && (
        <ol className="luck-strip" key={`${game.slug} ${drawn.length}`} aria-hidden="true">
          {strip.map((cover, i) => (
            <li key={i}>
              <GameArt game={cover} kind="cover" sizes="200px" eager />
            </li>
          ))}
        </ol>
      )}
      <div className="luck-game" inert={!open}>
        <div className="luck-cover">
          <GameArt key={game.slug} game={game} kind="cover" sizes="240px" eager />
        </div>
        <div className="luck-copy">
          <h3 ref={title} tabIndex={-1}>
            {game.title}
          </h3>
          <dl>
            <div>
              <dt>Genre</dt>
              <dd>{game.genres.map(getGenreLabel).join(", ")}</dd>
            </div>
            <div>
              <dt>To finish</dt>
              <dd>{game.timeSink}</dd>
            </div>
            <div>
              <dt>Pain level</dt>
              <dd>
                {LEVELS[game.pain - 1]!.name}
                <PainBar pain={game.pain} play={open} />
              </dd>
            </div>
          </dl>
          <div className="btns">
            <Link
              className="btn"
              to="/games/$slug"
              params={{ slug: game.slug }}
              onClick={(e) => carryArt(e.currentTarget, game.slug)}
            >
              View game
              <ArrowUpRight aria-hidden="true" />
            </Link>
            <button type="button" className="btn ghost" onClick={onAgain}>
              <Dices aria-hidden="true" />
              Roll again
            </button>
            <LibraryControl key={game.slug} gameSlug={game.slug} title={game.title} />
          </div>
        </div>
      </div>
      <button
        type="button"
        className="icon-btn luck-close"
        aria-label="Back to the levels"
        onClick={onClose}
      >
        <X aria-hidden="true" />
      </button>
    </div>
  );
}
