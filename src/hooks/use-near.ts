import { useEffect, useState, type RefObject } from "react";

/** True from the moment `ref` is less than `margin` away from the screen. */
export function useNear(ref: RefObject<Element | null>, margin: string): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        watcher.disconnect();
        setNear(true);
      },
      { rootMargin: margin },
    );
    watcher.observe(ref.current!);
    return () => watcher.disconnect();
  }, [ref, margin]);
  return near;
}
