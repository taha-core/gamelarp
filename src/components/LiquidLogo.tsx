import { CatchBoundary } from "@tanstack/react-router";
import { Suspense, lazy, useEffect, useState } from "react";
import { WORDMARK, WORDMARK_BOX } from "@/data/wordmark";
import { canDraw, whenIdle } from "@/lib/webgl";

const LogoMetal = lazy(() => import("@/components/LogoMetal"));

/**
 * The GameLarp wordmark in liquid silver. The still one is there from the first frame and stays;
 * the moving metal is drawn over exactly the same letters once the page has nothing left to do.
 */
export function LiquidLogo() {
  const [moving, setMoving] = useState(false);
  useEffect(() => whenIdle(() => setMoving(canDraw())), []);
  const { top, width, height } = WORDMARK_BOX;
  return (
    <span className="wordmark" aria-hidden="true">
      <svg viewBox={`0 ${top} ${width} ${height}`}>
        <defs>
          <linearGradient id="silver" x1="0" y1="0" x2="0.12" y2="1">
            <stop offset="0.1" />
            <stop offset="0.46" />
            <stop offset="0.58" />
            <stop offset="0.9" />
          </linearGradient>
        </defs>
        <path d={WORDMARK} fill="url(#silver)" />
      </svg>
      {moving && (
        <CatchBoundary getResetKey={() => "logo"} errorComponent={() => null}>
          <Suspense fallback={null}>
            <LogoMetal />
          </Suspense>
        </CatchBoundary>
      )}
    </span>
  );
}
