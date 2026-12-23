import { useEffect, useRef, type RefObject } from "react";

/** Marks a sticky bar with the class "stuck" while it holds on under the header. */
export function useStuck<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const look = () => {
      const top = parseFloat(getComputedStyle(el).top);
      el.classList.toggle("stuck", el.getBoundingClientRect().top <= top + 1);
    };
    look();
    window.addEventListener("scroll", look, { passive: true });
    return () => window.removeEventListener("scroll", look);
  }, []);
  return ref;
}
