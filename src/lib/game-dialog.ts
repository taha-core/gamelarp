import { useSyncExternalStore } from "react";

// The "Hours, notes and tags" dialog can be opened from any card; SiteLayout shows it.
let open: string | null = null;
const listeners = new Set<() => void>();

export function openGameDialog(gameSlug: string | null) {
  open = gameSlug;
  listeners.forEach((listener) => listener());
}

export function useGameDialog(): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => open,
  );
}
