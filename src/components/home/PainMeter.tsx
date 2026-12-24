import { useEffect, useLayoutEffect, useRef, type CSSProperties, type PointerEvent } from "react";
import { BY_LEVEL, LEVELS } from "@/data/pain-levels";
import { pull } from "@/lib/pain-row";
import { gsap } from "@/motion/core";
import { glaze, type Glass } from "@/motion/glass";
import { finePointer, motionOn } from "@/motion/prefs";

const COUNT = LEVELS.length;
/** In pixels: the bar, the marks under it, how far both lean, and their distance from the ends. */
const BAR = { top: 16, tall: 16 };
const MARKS = { top: 46, each: 10 };
const SLANT = 5;
const PAD = 14;

const toneAt = gsap.utils.interpolate(LEVELS.map(({ tone }) => tone));
const shadeAt = gsap.utils.interpolate(LEVELS.map(({ shade }) => shade));

/**
 * The pain bar as a control: five hits, and a glass handle that is dragged along them. It sticks to
 * a level when it comes near one. The slider underneath is the browser's own, so the arrow keys and
 * screen readers get what they expect.
 */
export function PainMeter({
  level,
  onChoose,
}: {
  level: number;
  onChoose: (level: number) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const art = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const lens = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const glass = useRef<Glass>(null);
  /** Where the handle is: 1 to 5, and anything between. */
  const hand = useRef({ at: level });
  const held = useRef(false);
  const chosen = useRef(level);
  chosen.current = level;
  /** Of the canvas on the page. Measured when it changes: doing that in every frame is slow. */
  const size = useRef({ width: 0, height: 0 });

  /** The bar is a picture, so that the glass can bend it. */
  function draw() {
    const el = canvas.current!;
    const pen = el.getContext("2d")!;
    const dense = Math.min(2, window.devicePixelRatio || 1);
    const { width: wide, height: tall } = size.current;
    if (!wide) return;
    if (el.width !== Math.round(wide * dense) || el.height !== Math.round(tall * dense)) {
      el.width = Math.round(wide * dense);
      el.height = Math.round(tall * dense);
    }
    const { at } = hand.current;
    const tone = toneAt((at - 1) / (COUNT - 1));
    pen.setTransform(dense, 0, 0, dense, 0, 0);
    // Opaque, because the glass sees white where there is nothing.
    pen.fillStyle = shadeAt((at - 1) / (COUNT - 1));
    pen.fillRect(0, 0, wide, tall);

    const each = (wide - PAD * 2) / COUNT;
    const x = PAD + (at - 0.5) * each;
    const full = PAD + at * each;
    const { top, tall: thick } = BAR;
    const shape = (from: number, to: number) => {
      pen.beginPath();
      pen.moveTo(from + SLANT, top);
      pen.lineTo(to + SLANT, top);
      pen.lineTo(to - SLANT, top + thick);
      pen.lineTo(from - SLANT, top + thick);
      pen.closePath();
    };
    for (let i = 0; i < COUNT; i++) {
      const from = PAD + i * each + (i ? 3 : SLANT);
      const to = PAD + (i + 1) * each - (i < COUNT - 1 ? 3 : SLANT);
      shape(from, to);
      pen.fillStyle = "rgb(255 255 255 / 14%)";
      pen.fill();
      if (full <= from) continue;
      shape(from, Math.min(to, full));
      pen.fillStyle = tone;
      // The hits already taken are behind the one being taken.
      pen.globalAlpha = i + 1 < at - 0.5 ? 0.62 : 1;
      pen.fill();
      pen.globalAlpha = 1;
    }
    // Marks that rise toward the handle, like filings to a magnet.
    const marks = COUNT * MARKS.each;
    for (let i = 0; i <= marks; i++) {
      const px = PAD + (i / marks) * (wide - PAD * 2);
      const near = Math.exp(-(((px - x) / (each * 0.32)) ** 2));
      const whole = i % MARKS.each === MARKS.each / 2;
      pen.globalAlpha = 0.28 + near * 0.72;
      pen.fillStyle = px <= full ? tone : "#fff";
      pen.fillRect(px - 0.75, MARKS.top, 1.5, (whole ? 7 : 4) + near * 9);
    }
    pen.globalAlpha = 1;

    root.current!.style.setProperty("--x", `${x}px`);
    root.current!.style.setProperty("--now-tone", tone);
    glass.current?.moved();
  }
  const paint = useRef(draw);
  paint.current = draw;

  // The level was changed: here, on a panel, or by a swipe. The handle goes there from where it is.
  useLayoutEffect(() => {
    if (held.current) return;
    const slide = gsap.to(hand.current, {
      at: level,
      duration: motionOn ? 0.5 : 0,
      ease: "power3.out",
      overwrite: true,
      onUpdate: () => paint.current(),
    });
    return () => void slide.kill();
  }, [level]);

  // A layout effect ends before its elements go. An ordinary one ends later, and in between this
  // would draw on a canvas that is gone, like a handle that is still on its way.
  useLayoutEffect(() => {
    const moving = hand.current;
    const watcher = new ResizeObserver(([entry]) => {
      size.current = entry!.contentRect;
      paint.current();
    });
    watcher.observe(canvas.current!);
    return () => {
      watcher.disconnect();
      gsap.killTweensOf(moving);
    };
  }, []);

  // The glass, for as long as the meter is on screen. Phones keep the lighter handle.
  useEffect(() => {
    if (!finePointer) return;
    const remove = () => {
      glass.current?.remove();
      glass.current = null;
    };
    const watcher = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) glass.current ??= glaze(art.current!, lens.current!);
      else remove();
    });
    watcher.observe(root.current!);
    return () => {
      watcher.disconnect();
      remove();
    };
  }, []);

  function follow(e: PointerEvent, duration: number) {
    const box = canvas.current!.getBoundingClientRect();
    const at = ((e.clientX - box.left - PAD) / (box.width - PAD * 2)) * COUNT + 0.5;
    gsap.to(hand.current, {
      at: pull(at, COUNT),
      duration: motionOn ? duration : 0,
      ease: "power3.out",
      overwrite: true,
      onUpdate: () => paint.current(),
    });
    const near = Math.min(COUNT, Math.max(1, Math.round(at)));
    if (near !== chosen.current) onChoose(near);
  }
  function release() {
    if (!held.current) return;
    held.current = false;
    delete root.current!.dataset["held"];
    gsap.to(hand.current, {
      at: chosen.current,
      duration: motionOn ? 0.35 : 0,
      ease: "power3.out",
      overwrite: true,
      onUpdate: () => paint.current(),
    });
  }

  const { name } = LEVELS[level - 1]!;
  return (
    <div
      ref={root}
      className="hurt-meter"
      style={{ "--count": COUNT } as CSSProperties}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault(); // or the labels are selected as text
        e.currentTarget.setPointerCapture(e.pointerId);
        held.current = true;
        root.current!.dataset["held"] = "";
        input.current!.focus({ preventScroll: true });
        follow(e, 0.3);
      }}
      onPointerMove={(e) => {
        if (held.current) follow(e, 0.14);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
    >
      <input
        ref={input}
        type="range"
        min={1}
        max={COUNT}
        step={1}
        value={level}
        aria-label="Pain level"
        aria-valuetext={`Level ${level}, ${name}, ${BY_LEVEL[level - 1]!.length} games`}
        onChange={(e) => onChoose(Number(e.target.value))}
      />
      <div className="hurt-track" ref={art} aria-hidden="true">
        <canvas ref={canvas} />
        <div className="hurt-lens" ref={lens} />
      </div>
      <div className="hurt-stops" aria-hidden="true">
        {LEVELS.map((stop) => (
          <span key={stop.level} className={stop.level === level ? "on" : undefined}>
            {stop.name}
          </span>
        ))}
      </div>
    </div>
  );
}
