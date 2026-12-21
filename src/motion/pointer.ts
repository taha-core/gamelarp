import { gsap } from "./core";

/*
 * Pointer effects for the whole site, from one listener instead of one per card:
 *   data-tilt       leans toward the pointer in 3D and carries a light (--lx, --ly) across it
 *   data-magnetic   is pulled a little toward the pointer
 */
type Mover = Record<"x" | "y", (value: number) => void>;

const TILT = 9;
const PULL = 0.28;
const movers = new WeakMap<HTMLElement, Mover>();
let current: HTMLElement | null = null;

function moverFor(el: HTMLElement): Mover {
  let mover = movers.get(el);
  if (!mover) {
    const options = { duration: 0.7, ease: "power3.out" };
    const tilts = el.hasAttribute("data-tilt");
    if (tilts) gsap.set(el, { transformPerspective: 900 });
    mover = {
      x: gsap.quickTo(el, tilts ? "rotationY" : "x", options),
      y: gsap.quickTo(el, tilts ? "rotationX" : "y", options),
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
      const el = target?.closest<HTMLElement>("[data-magnetic], [data-tilt]") ?? null;
      if (el !== current) release();
      if (!el) return;
      current = el;
      const box = el.getBoundingClientRect();
      const x = (e.clientX - box.left) / box.width;
      const y = (e.clientY - box.top) / box.height;
      const mover = moverFor(el);
      if (el.hasAttribute("data-tilt")) {
        mover.x((x - 0.5) * TILT * 2);
        mover.y((0.5 - y) * TILT * 2);
        el.style.setProperty("--lx", `${x * 100}%`);
        el.style.setProperty("--ly", `${y * 100}%`);
      } else {
        mover.x((x - 0.5) * box.width * PULL);
        mover.y((y - 0.5) * box.height * PULL);
      }
    },
    { passive: true },
  );
  document.addEventListener("pointerleave", release);
}
