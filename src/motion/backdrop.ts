import { useLayoutEffect, type RefObject } from "react";
import { getFloor } from "@/data/catalog";

/*
 * What the background behind the page is showing. Pages write it, components/Backdrop.tsx reads it.
 * The ribbon is read on every drawn frame, so it is a plain object and never React state.
 */
let game: string | null = null;
const watchers = new Set<() => void>();

/** The page takes on a game's colours; null goes back to GameLarp's own. */
export function setGame(slug: string | null) {
  if (slug) document.body.style.setProperty("--now", getFloor(slug));
  else document.body.style.removeProperty("--now");
  if (slug === game) return;
  game = slug;
  watchers.forEach((tell) => tell());
}
export const currentGame = () => game;
/** For useSyncExternalStore. */
export function watchGame(tell: () => void) {
  watchers.add(tell);
  return () => void watchers.delete(tell);
}

/**
 * The light along the lower edge of the opening scene: `x` is where the chosen thumbnail stands,
 * from 0 to 1 across the screen, and `under` how far down that edge is.
 */
export const ribbon = { x: 0.8, under: 0 };

/** Keeps the background as tall as the opening scene or banner that stands in front of it. */
export function useScene(scene: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = scene.current;
    if (!el) return;
    const measure = () => {
      ribbon.under = el.offsetHeight;
      document.documentElement.style.setProperty("--scene", `${el.offsetHeight}px`);
    };
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => {
      watcher.disconnect();
      document.documentElement.style.removeProperty("--scene");
    };
  }, [scene]);
}
