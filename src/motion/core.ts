import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { useLayoutEffect, type DependencyList, type RefObject } from "react";
import { motionOn } from "./prefs";

gsap.registerPlugin(ScrollTrigger, SplitText);
gsap.defaults({ ease: "expo.out", duration: 0.7 });

export { ScrollTrigger, SplitText, gsap };

/** Wide screens with a mouse: pinned and pointer-driven scenes only run here. */
export const DESKTOP = "(min-width: 1024px) and (hover: hover) and (pointer: fine)";

/**
 * Runs a GSAP setup inside `scope` and undoes all of it (tweens, triggers, split text, pins) when
 * the component leaves or `deps` change. Does nothing when motion is off, so the plain markup has
 * to be the finished state.
 */
export function useMotion(
  scope: RefObject<HTMLElement | null>,
  setup: (context: gsap.Context) => void | (() => void),
  deps: DependencyList = [],
) {
  useLayoutEffect(() => {
    if (!motionOn || !scope.current) return;
    let failed = false;
    const context = gsap.context((self) => {
      try {
        return setup(self);
      } catch (error) {
        // An animation that can't start must not take the page with it.
        console.error(error);
        failed = true;
        return undefined;
      }
    }, scope.current);
    if (failed) context.revert();
    return () => context.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller lists what to re-run for
  }, deps);
}
