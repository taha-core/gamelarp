import { gsap } from "./core";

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
