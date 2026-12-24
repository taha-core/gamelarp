import { CatchBoundary } from "@tanstack/react-router";
import { Dices } from "lucide-react";
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { NextChallenge } from "@/components/home/NextChallenge";
import { PainMark } from "@/components/home/PainMark";
import { PainMeter } from "@/components/home/PainMeter";
import { PanelDeck, PanelRow, useShows } from "@/components/home/PainPanels";
import { BY_LEVEL, LEVELS, toneOf } from "@/data/pain-levels";
import { useMedia } from "@/hooks/use-mobile";
import { useNear } from "@/hooks/use-near";
import { canDraw, whenIdle } from "@/lib/webgl";
import { motionOn } from "@/motion/prefs";

const PainLuck = lazy(() =>
  import("@/components/home/PainLuck").then((m) => ({ default: m.PainLuck })),
);
const PainAir = lazy(() => import("@/components/home/PainAir"));

/** Five panels don't fit next to each other below this. */
const WIDE = "(min-width: 1000px)";

/** What was chosen last, for a visitor who comes back to the page from a game. */
const left = { level: 3, locked: false };

/**
 * The home page's level select: five panels, a meter that does the same, one game drawn at random
 * and a row of games to play next. All of them follow one number, the pain level.
 */
export function PickYourPain() {
  const root = useRef<HTMLElement>(null);
  const [level, setLevel] = useState(left.level);
  const [locked, setLocked] = useState(left.locked);
  const [playing, setPlaying] = useState(motionOn);
  /** How often a game was drawn since the draw was opened. 0 is closed. */
  const [rolls, setRolls] = useState(0);
  const none = !BY_LEVEL[level - 1]!.length;
  const rolling = rolls > 0 && !none;
  const near = useNear(root, "10%");
  const [air, setAir] = useState(false);
  const wide = useMedia(WIDE);
  const shows = useShows();
  const luck = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    Object.assign(left, { level, locked });
  }, [level, locked]);

  const choose = useCallback((next: number, lock: boolean) => {
    setLevel(next);
    if (lock) setLocked(true);
  }, []);

  // The moving air comes with the section. All of it stands still while that is off screen (pain.css).
  useEffect(() => {
    if (!near) return;
    return whenIdle(() => setAir(canDraw()));
  }, [near]);
  useEffect(() => {
    const el = root.current!;
    const seen = new IntersectionObserver(([entry]) => {
      el.toggleAttribute("data-away", !entry?.isIntersecting);
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  const noAir = useCallback(() => setAir(false), []);
  const roll = () => setRolls((n) => n + 1);
  const closeLuck = useCallback(() => {
    setRolls(0);
    luck.current?.focus({ preventScroll: true });
  }, []);

  const panels = {
    open: level - 1,
    locked,
    shows,
    playing: playing && !rolling,
    onPlay: setPlaying,
    onOpen: (i: number, lock: boolean) => choose(i + 1, lock),
  };
  return (
    <section
      ref={root}
      className="hurt"
      data-level={level}
      data-rolling={rolling ? "" : undefined}
      aria-labelledby="hurt-title"
    >
      <div className="hurt-ground" aria-hidden="true" />
      <div className="hurt-light" aria-hidden="true">
        {LEVELS.map((l) => (
          <i
            key={l.level}
            className={l.level === level ? "on" : undefined}
            style={
              {
                "--c1": l.palette[0],
                "--c2": l.palette[1],
                "--c3": l.palette[2],
                "--spot": `${8 + l.level * 14}%`,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <header className="wrap hurt-head">
        <h2 id="hurt-title" className="display" data-split="">
          Pick your pain
        </h2>
        <p className="lead">How much suffering are you signing up for?</p>
        <PainMark level={level} locked={locked || rolling} onOpen={panels.onOpen} />
      </header>
      <div className="hurt-stage">
        <div className="hurt-panels" inert={rolling} data-art-holder="">
          {wide ? (
            <PanelRow {...panels}>
              {air && (
                <CatchBoundary getResetKey={() => "air"} errorComponent={() => null}>
                  <Suspense fallback={null}>
                    <PainAir level={level} onTooSlow={noAir} />
                  </Suspense>
                </CatchBoundary>
              )}
            </PanelRow>
          ) : (
            <PanelDeck {...panels} />
          )}
        </div>
        {rolling && (
          <Suspense fallback={null}>
            <PainLuck level={level} turn={rolls} onAgain={roll} onClose={closeLuck} />
          </Suspense>
        )}
      </div>
      <div className="wrap hurt-dash" style={toneOf(level)}>
        <PainMeter level={level} onChoose={(next) => choose(next, true)} />
        <button
          ref={luck}
          type="button"
          className="btn hurt-roll"
          aria-expanded={rolling}
          disabled={none}
          onClick={roll}
        >
          <Dices aria-hidden="true" />
          Test my luck
        </button>
      </div>
      <NextChallenge level={level} />
    </section>
  );
}
