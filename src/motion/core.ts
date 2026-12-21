import gsap from "gsap";
import { Flip } from "gsap/Flip";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { useLayoutEffect, type DependencyList, type RefObject } from "react";
import { motionOn } from "./prefs";

gsap.registerPlugin(ScrollTrigger, SplitText, Flip);
gsap.defaults({ ease: "expo.out", duration: 1 });

export { Flip, ScrollTrigger, SplitText, gsap };

/** Wide screens with a mouse: pinned and pointer-driven scenes only run here. */
export const DESKTOP = "(min-width: 1024px) and (hover: hover) and (pointer: fine)";

/**
 * Runs a GSAP setup inside `scope` and undoes all of it (tweens, triggers, split text, pins) when
 * the component leaves or `deps` change. Does nothing when motion is off, so the plain markup has
 * to be the finished state.
 */
export function useMotion(
  scope: RefObject<HTMLElement | null>,
  setup: () => void | (() => void),
  deps: DependencyList = [],
) {
  useLayoutEffect(() => {
    if (!motionOn || !scope.current) return;
    const context = gsap.context(setup, scope.current);
    return () => context.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller lists what to re-run for
  }, deps);
}

/** Lets the page take on a game's colour; null goes back to the plain dark. */
export function setFloor(color: string | null) {
  if (color) document.body.style.setProperty("--now", color);
  else document.body.style.removeProperty("--now");
}
