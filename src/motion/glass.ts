import type { LiquidGlass as Library } from "@ybouane/liquidglass";
import { canDraw, whenIdle } from "@/lib/webgl";

export interface Glass {
  /** It only looks again at what is behind it when it is told to. */
  moved(): void;
  /** Takes the glass out of the lens. */
  remove(): void;
}

/** Setting up takes a few frames, and two set-ups at once would both put a canvas in the lens. */
let queue: Promise<unknown> = Promise.resolve();

/**
 * Turns `lens` into a piece of glass that bends the pictures lying next to it in `root`. Only those:
 * the library reads the direct children of `root` and nothing else on the page. The lens has a rim
 * and a highlight of its own in CSS (home.css), which are all there is until this is ready, on
 * phones and wherever it can't run.
 */
export function glaze(root: HTMLElement, lens: HTMLElement): Glass {
  let gone = false;
  let glass: Library | undefined;
  const wanted = () => !gone && root.isConnected;
  queue = queue
    .then(async () => {
      if (!wanted() || !canDraw()) return;
      await new Promise<void>((go) => void whenIdle(go));
      await Promise.all([...root.querySelectorAll("img")].map((img) => img.decode()));
      const { LiquidGlass } = await import("@ybouane/liquidglass");
      if (!wanted()) return;
      const made = await LiquidGlass.init({
        root,
        glassElements: [lens],
        defaults: {
          cornerRadius: 12,
          zRadius: 7,
          refraction: 0.42,
          chromAberration: 0.06,
          edgeHighlight: 0.1,
          specular: 0.2,
          fresnel: 0.35,
          shadowOpacity: 0.4,
          shadowSpread: 12,
          shadowOffsetY: 4,
        },
      });
      // Left while it was being set up. Only a finished one can be taken down cleanly.
      if (gone) return breakUp(made);
      glass = made;
      root.dataset["glass"] = "on";
    })
    .catch(() => {
      // A cover that didn't load, or no WebGL: the rim stays.
    });
  return {
    moved: () => glass?.markChanged(lens),
    remove() {
      gone = true;
      if (glass) breakUp(glass);
      glass = undefined;
      delete root.dataset["glass"];
    },
  };
}

/**
 * destroy() leaves the WebGL context to the garbage collector. A browser only keeps 16, and takes
 * the oldest away first: that would be the logo's or the background's.
 */
function breakUp(glass: Library) {
  glass.destroy();
  glass.renderer.gl.getExtension("WEBGL_lose_context")?.loseContext();
}
