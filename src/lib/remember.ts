import { useState } from "react";

/** A harmless choice about how a page looks, kept in this browser only. */
export function useRemembered<T extends string>(key: string, options: readonly T[], first: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(`gamelarp.${key}`);
      return options.find((option) => option === saved) ?? first;
    } catch {
      return first;
    }
  });
  const set = (next: T) => {
    setValue(next);
    try {
      localStorage.setItem(`gamelarp.${key}`, next);
    } catch {
      // Storage is blocked: the choice lasts until the page is left.
    }
  };
  return [value, set] as const;
}
