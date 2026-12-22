import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { ScrollTrigger, gsap } from "./core";
import { motionOn } from "./prefs";

/**
 * Where each item is, for those on screen or just off it. All the reading happens in one go:
 * GSAP's Flip plugin lays the page out again per item, which takes seconds with 300 cards.
 */
function places(list: HTMLElement): Map<HTMLElement, DOMRect> {
  const margin = window.innerHeight / 3;
  const found = new Map<HTMLElement, DOMRect>();
  for (const item of list.children) {
    const box = item.getBoundingClientRect();
    if (box.bottom > -margin && box.top < window.innerHeight + margin) {
      found.set(item as HTMLElement, box);
    }
  }
  return found;
}

/**
 * Moves the items of a list from their old places to their new ones when it is filtered or
 * sorted. Call the returned function just before the change; `order` is what the list shows.
 */
export function useFlip(list: RefObject<HTMLElement | null>, order: string): () => void {
  const before = useRef<Map<HTMLElement, DOMRect> | null>(null);

  useLayoutEffect(() => {
    const from = before.current;
    before.current = null;
    if (!from || !list.current) return;
    const items = new Set(list.current.children);
    // Cards still waiting for their scroll reveal would stay hidden in their new place.
    for (const trigger of ScrollTrigger.getAll()) {
      if (trigger.trigger && items.has(trigger.trigger)) trigger.kill();
    }
    // GSAP's own clearProps reads the layout again for every card, so its styles are dropped by hand
    // and each move below says where it ends, x and y included.
    const styled = [...items].filter((item) => item.getAttribute("style"));
    if (styled.length) gsap.killTweensOf(styled);
    for (const item of styled) item.removeAttribute("style");

    const now = places(list.current);
    const moved = [...now.keys()].filter((item) => from.has(item));
    const added = [...now.keys()].filter((item) => !from.has(item));
    const settled = { x: 0, y: 0, clearProps: "all" };
    if (moved.length) {
      const x = (_: number, item: HTMLElement) => from.get(item)!.left - now.get(item)!.left;
      const y = (_: number, item: HTMLElement) => from.get(item)!.top - now.get(item)!.top;
      gsap.fromTo(moved, { x, y }, settled);
    }
    if (added.length) {
      const hidden = { x: 0, y: 0, autoAlpha: 0, scale: 0.96 };
      gsap.fromTo(added, hidden, { ...settled, autoAlpha: 1, scale: 1, duration: 0.5 });
    }
  }, [list, order]);

  return useCallback(() => {
    if (motionOn && list.current) before.current = places(list.current);
  }, [list]);
}
