import { CatchBoundary, rootRouteId, useRouterState } from "@tanstack/react-router";
import {
  Suspense,
  lazy,
  useEffect,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import { paletteOf } from "@/data/palettes";
import { currentTheme, lookOf, watchTheme } from "@/lib/theme";
import { canDraw, whenIdle } from "@/lib/webgl";
import { currentGame, watchGame } from "@/motion/backdrop";

const BackdropScene = lazy(() => import("@/components/BackdropScene"));

/**
 * stage: under a game's art, from its lower half into the next section. full: the whole first
 * screen. band: behind a page's heading, gone where the reading starts.
 */
function kindOf(pathname: string): "stage" | "full" | "band" | null {
  if (pathname === "/" || pathname.startsWith("/games/")) return "stage";
  if (/^\/(login|reset|verify)/.test(pathname)) return "full";
  // Moderators and administrators are there to work.
  return pathname.startsWith("/admin") ? null : "band";
}

/**
 * The one background of the site. It is there from the first frame as a plain CSS gradient; the
 * moving version (BackdropScene.tsx) loads once the page has nothing left to do, and fades in over
 * it in the same colours. Without WebGL or with motion off the CSS one simply stays.
 */
export function Backdrop() {
  // The matches change together with the page on screen; the location already does on the click.
  // An unknown address and a page that failed have no scene, whatever their path says.
  const pathname = useRouterState({
    select: ({ matches }) => {
      const page = matches.at(-1);
      const lost = !page || page.routeId === rootRouteId || /notFound|error/.test(page.status);
      return lost ? "" : page.pathname;
    },
  });
  const game = useSyncExternalStore(watchGame, currentGame);
  const look = lookOf(useSyncExternalStore(watchTheme, currentTheme));
  const [moving, setMoving] = useState(false);
  useEffect(() => whenIdle(() => setMoving(canDraw())), []);

  const kind = kindOf(pathname);
  if (!kind || (look.plain && kind !== "stage")) return null;
  // A game's art is dark in every look, and so is what it fades into.
  const tone = kind === "stage" ? "dark" : look.tone;
  const palette = (kind === "stage" && look.stage) || look.palette || paletteOf(game);
  return (
    <div
      className="backdrop"
      data-kind={kind}
      data-tone={tone}
      aria-hidden="true"
      style={{ "--c1": palette[0], "--c2": palette[1], "--c3": palette[2] } as CSSProperties}
    >
      {moving && (
        <CatchBoundary getResetKey={() => "backdrop"} errorComponent={() => null}>
          <Suspense fallback={null}>
            <BackdropScene palette={palette} tone={tone} lit={pathname === "/"} />
          </Suspense>
        </CatchBoundary>
      )}
    </div>
  );
}
