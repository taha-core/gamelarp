import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { Flip, ScrollTrigger, gsap } from "./core";
import { motionOn } from "./prefs";

/** Items on screen or just off it: moving all 60 cards would hold up the page for no one to see. */
function near(list: HTMLElement): HTMLElement[] {
  const margin = window.innerHeight / 3;
  return ([...list.children] as HTMLElement[]).filter((item) => {
    const box = item.getBoundingClientRect();
    return box.bottom > -margin && box.top < window.innerHeight + margin;
  });
}

/**
 * Moves the items of a list from their old places to their new ones when it is filtered or
 * sorted. Call the returned function just before the change; `order` is what the list shows.
 */
export function useFlip(list: RefObject<HTMLElement | null>, order: string): () => void {
  const before = useRef<Flip.FlipState | null>(null);

  useLayoutEffect(() => {
    const state = before.current;
    before.current = null;
    if (!state || !list.current) return;
    const items = [...list.current.children] as HTMLElement[];
    // Cards still waiting for their scroll reveal would stay hidden in their new place.
    for (const trigger of ScrollTrigger.getAll()) {
      if (items.includes(trigger.trigger as HTMLElement)) trigger.kill();
    }
    gsap.set(
      items.filter((item) => item.getAttribute("style")),
      { clearProps: "all" },
    );
    const moving = near(list.current);
    Flip.from(state, {
      targets: moving,
      duration: 0.7,
      ease: "expo.out",
      onEnter: (added) =>
        gsap.fromTo(
          added,
          { autoAlpha: 0, scale: 0.86 },
          { autoAlpha: 1, scale: 1, duration: 0.5 },
        ),
      onComplete: () => gsap.set(moving, { clearProps: "all" }),
    });
  }, [list, order]);

  return useCallback(() => {
    if (!motionOn || !list.current) return;
    Flip.killFlipsOf(list.current.children);
    before.current = Flip.getState(near(list.current));
  }, [list]);
}
