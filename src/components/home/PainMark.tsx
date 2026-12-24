import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
} from "react";
import drawing from "@/data/pain-mark.json";
import { LEVELS, toneOf } from "@/data/pain-levels";
import { useNear } from "@/hooks/use-near";
import { INTENT, SLAB, slabAt, stackUp } from "@/lib/pain-row";
import { gsap } from "@/motion/core";
import { motionOn } from "@/motion/prefs";

/** The drawing's box: as wide as the tile, and as tall as the stack when it is pulled apart. */
const BOX = { x: -120, y: -72, width: 240, height: 213 };

const { left, right } = drawing;
/** Where the G meets the tile, from its left end (0) to its right one (1). */
const footAt = gsap.utils.interpolate(drawing.rim);
const dots = (list: typeof drawing.dots) => list.map(({ x, y }) => `M${x} ${y}h0`).join("");

/**
 * GameLarp's G in five slabs, one for each pain level, with the one of the open level lit. Sideways
 * a pointer pulls the stack apart; up and down it picks a slab, and with it the level. The keyboard
 * and screen readers have the meter for that, so to them this is only a picture.
 */
export function PainMark({
  level,
  locked,
  onOpen,
}: {
  level: number;
  locked: boolean;
  /** `lock` when somebody clicked, and not only pointed. */
  onOpen: (level: number, lock: boolean) => void;
}) {
  const root = useRef<SVGSVGElement>(null);
  /** The slab under the pointer. */
  const [at, setAt] = useState<number | null>(null);
  const lit = at ?? level - 1;
  /** How far the stack is pulled apart, from 0 to 1. */
  const apart = useRef(0);
  const settle = useRef<(picked: number) => void>(() => {});
  const timer = useRef(0);

  // The slabs wait apart, and come together when they are first seen.
  const seen = useNear(root, "-12% 0px");
  useLayoutEffect(() => {
    const slabs = [...root.current!.querySelectorAll("g")];
    const heights = stackUp(2, 0).map((foot, i) => foot + i * 8);
    const draw = () => {
      let under = 0; // the top of what a slab stands over: the tile first
      slabs.forEach((slab, i) => {
        const height = heights[i]!;
        slab.setAttribute("transform", `translate(0 ${-height})`);
        const drops = [left, right].map(({ x, y }) => `M${x} ${y}v${height - under}`);
        slab.firstElementChild!.setAttribute("d", drops.join(""));
        under = height + SLAB;
      });
    };
    draw();
    settle.current = (picked) =>
      void gsap.to(heights, {
        endArray: stackUp(picked, apart.current),
        duration: motionOn ? 0.55 : 0,
        ease: "power3.out",
        overwrite: true,
        onUpdate: draw,
      });
    return () => gsap.killTweensOf([heights]); // without the brackets it looks for five targets
  }, []);
  useLayoutEffect(() => {
    if (seen) settle.current(lit);
  }, [seen, lit]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  /** Where the pointer is: how far across the G, from 0 to 1, and how high over its foot. */
  function spot(e: MouseEvent) {
    const box = root.current!.getBoundingClientRect();
    const x = BOX.x + ((e.clientX - box.left) / box.width) * BOX.width;
    const y = BOX.y + ((e.clientY - box.top) / box.height) * BOX.height;
    const across = gsap.utils.clamp(0, 1, (x - left.x) / (right.x - left.x));
    return { across, height: footAt(across) - y };
  }
  function point(e: PointerEvent) {
    const { across, height } = spot(e);
    const now = slabAt(height, lit, apart.current); // as it stands, before it opens
    apart.current = across;
    settle.current(now);
    if (now === at) return;
    setAt(now);
    window.clearTimeout(timer.current);
    if (e.pointerType !== "mouse" || locked || now === level - 1) return;
    timer.current = window.setTimeout(() => onOpen(now, false), INTENT);
  }
  function leave() {
    window.clearTimeout(timer.current);
    apart.current = 0;
    settle.current(level - 1);
    setAt(null);
  }
  function choose(e: MouseEvent) {
    window.clearTimeout(timer.current);
    onOpen(slabAt(spot(e).height, lit, apart.current), true);
  }

  return (
    <svg
      ref={root}
      className="hurt-g"
      viewBox={`${BOX.x} ${BOX.y} ${BOX.width} ${BOX.height}`}
      style={{ ...toneOf(level), "--shade": LEVELS[level - 1]!.shade } as CSSProperties}
      aria-hidden="true"
      onPointerMove={point}
      onPointerLeave={leave}
      onPointerCancel={leave}
      onClick={choose}
    >
      <path className="side" d={drawing.tile.side} />
      <path className="top" d={drawing.tile.top} />
      <path className="shadow" d={drawing.top} transform={`translate(0 ${SLAB})`} />
      {LEVELS.map(({ level: number, tone }, i) => (
        <g
          key={number}
          className={i === lit ? "on" : undefined}
          style={{ "--lit": tone } as CSSProperties}
        >
          <path className="drop" />
          {drawing.walls.map(({ band, edge }) => (
            <Fragment key={edge}>
              <path className="side" d={band} />
              <path d={edge} />
            </Fragment>
          ))}
          <path className="top" d={drawing.top} />
          <path d={drawing.back} />
          <path className="crease" d={drawing.crease} />
          <path className="dots off" d={dots(drawing.dots.slice(number))} />
          <path className="dots" d={dots(drawing.dots.slice(0, number))} />
        </g>
      ))}
      {/* All that answers the pointer: the G, its gaps, and as far up as it goes when it opens. */}
      <path className="reach" d="M-66-54 71-70V75L3 116-34 98-55 88-66 72z" />
    </svg>
  );
}
