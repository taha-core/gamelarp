import { gsap } from "./core";
import { finePointer } from "./prefs";

/*
 * Cards marked data-tilt lean a little toward the pointer in 3D. One listener for the whole site
 * instead of one per card.
 */
type Mover = Record<"x" | "y", (value: number) => void>;

const TILT = 4;
const movers = new WeakMap<HTMLElement, Mover>();
let current: HTMLElement | null = null;

function moverFor(el: HTMLElement): Mover {
  let mover = movers.get(el);
  if (!mover) {
    const options = { duration: 0.5, ease: "power3.out" };
    gsap.set(el, { transformPerspective: 900 });
    el.dataset["leans"] = "";
    mover = {
      x: gsap.quickTo(el, "rotationY", options),
      y: gsap.quickTo(el, "rotationX", options),
    };
    movers.set(el, mover);
  }
  return mover;
}

function release() {
  if (!current) return;
  const mover = moverFor(current);
  mover.x(0);
  mover.y(0);
  current = null;
}

export function startPointerEffects() {
  document.addEventListener(
    "pointermove",
    (e) => {
      const target = e.target instanceof Element ? e.target : null;
      const el = target?.closest<HTMLElement>("[data-tilt]") ?? null;
      if (el !== current) release();
      if (!el) return;
      current = el;
      const box = el.getBoundingClientRect();
      const mover = moverFor(el);
      mover.x(((e.clientX - box.left) / box.width - 0.5) * TILT * 2);
      mover.y((0.5 - (e.clientY - box.top) / box.height) * TILT * 2);
    },
    { passive: true },
  );
  document.addEventListener("pointerleave", release);
}

/**
 * Slides the art behind a scene a few pixels against the pointer, and back when it leaves. The
 * character in front goes further, being nearer, which is what gives the scene its depth.
 */
export function driftWithPointer(area: HTMLElement, art: HTMLElement): () => void {
  if (!finePointer) return () => {};
  const options = { duration: 0.9, ease: "power3.out", overwrite: "auto" } as const;
  const drift = (x: number, y: number) => {
    gsap.to(art, { x: x * 14, y: y * 8, ...options });
    // A game without a cutout has no figure.
    const characters = area.querySelectorAll(".character, .front");
    if (characters.length > 0) gsap.to(characters, { x: x * 34, y: y * 14, ...options });
  };
  const onMove = (e: PointerEvent) =>
    drift(0.5 - e.clientX / window.innerWidth, 0.5 - e.clientY / window.innerHeight);
  const onLeave = () => drift(0, 0);
  area.addEventListener("pointermove", onMove, { passive: true });
  area.addEventListener("pointerleave", onLeave);
  return () => {
    area.removeEventListener("pointermove", onMove);
    area.removeEventListener("pointerleave", onLeave);
    gsap.killTweensOf([art, ...area.querySelectorAll(".character, .front")]);
  };
}
