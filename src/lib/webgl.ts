import { motionOn } from "@/motion/prefs";

let answer: boolean | undefined;

/**
 * Whether the moving extras (the gradient, the liquid logo, the glass lens) may load. They stay out
 * with motion off, on a data saver, on very small machines and without a real graphics chip; each
 * has a still version in plain CSS underneath.
 */
export function canDraw(): boolean {
  if (answer !== undefined) return answer;
  const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  if (!motionOn || saving || navigator.hardwareConcurrency < 4) return (answer = false);
  try {
    const gl = document
      .createElement("canvas")
      .getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return (answer = !!gl);
  } catch {
    return (answer = false);
  }
}

/** Each of the three compiles shaders when it starts, and all at once they would freeze the page. */
const APART = 500;
let line: Promise<unknown> = new Promise<void>((go) => {
  if (document.readyState === "complete") go();
  else window.addEventListener("load", () => go(), { once: true });
});

/**
 * Runs once the page is drawn, the browser has nothing better to do and whoever asked before has
 * started. Returns a way to call it off.
 */
export function whenIdle(run: () => void): () => void {
  let off = false;
  line = line.then(async () => {
    if (off) return;
    // Safari has no requestIdleCallback.
    await new Promise<unknown>((go) =>
      "requestIdleCallback" in window
        ? requestIdleCallback(go, { timeout: 2500 })
        : globalThis.setTimeout(go, 600),
    );
    if (off) return;
    run();
    await new Promise((go) => globalThis.setTimeout(go, APART));
  });
  return () => {
    off = true;
  };
}
