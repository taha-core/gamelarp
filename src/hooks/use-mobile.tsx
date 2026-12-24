import { useCallback, useSyncExternalStore } from "react";

/** Whether a media query matches, right from the first render on. */
export function useMedia(query: string): boolean {
  const watch = useCallback(
    (changed: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", changed);
      return () => list.removeEventListener("change", changed);
    },
    [query],
  );
  return useSyncExternalStore(watch, () => window.matchMedia(query).matches);
}

export const useIsMobile = () => useMedia("(max-width: 767px)");
