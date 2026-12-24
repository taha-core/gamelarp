import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { setGame } from "@/motion/backdrop";
import { ScrollTrigger, useMotion } from "@/motion/core";
import { motionOn } from "@/motion/prefs";
import { revealPage } from "@/motion/reveal";

/**
 * The wrapper around every route: runs the scroll reveals (src/motion/reveal.ts), cleans them up
 * on the way out, and gives the page the colours of the `game` it is about.
 */
export function Page({
  children,
  className,
  game = null,
}: {
  children: ReactNode;
  className?: string;
  /** Its slug. */
  game?: string | null;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!game) return;
    setGame(game);
    return () => setGame(null);
  }, [game]);

  useMotion(ref, (context) => {
    const stopReveals = revealPage(context);
    // Reviews, filters and opened menus change the page's height: re-measure the triggers.
    let timer = 0;
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => ScrollTrigger.refresh(), 200);
    });
    if (ref.current) observer.observe(ref.current);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      stopReveals();
    };
  });

  return (
    <div ref={ref} className={className}>
      <StartAtTop />
      {children}
    </div>
  );
}

/**
 * Animations measure the page as they are set up, so a new page has to be at the top by then, not
 * where the last page was scrolled to. The first child's effects run first. The router then puts
 * the scroll back where it was when the player goes back.
 */
function StartAtTop() {
  useLayoutEffect(() => {
    if (motionOn) window.scrollTo({ top: 0, behavior: "instant" });
  }, []);
  return null;
}
