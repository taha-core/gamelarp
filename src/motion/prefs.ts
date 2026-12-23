// Whether the site moves. The system's "reduce motion" setting decides, unless the visitor has
// used the Motion switch in the footer (or the notice that points to it).
const KEY = "gamelarp.motion";

function savedChoice(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null; // Storage is blocked: follow the system.
  }
}

/** What the visitor picked in this browser, or null when it follows the system. */
export function motionChoice(): "on" | "off" | null {
  const saved = savedChoice();
  return saved === "on" || saved === "off" ? saved : null;
}

const choice = savedChoice();
const systemReduces = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const motionOn = choice ? choice === "on" : !systemReduces;

/** True when animations are off only because the system asks for it, so the site can say so. */
export const offBySystem = systemReduces && choice === null;

/** A mouse or trackpad, for the effects that follow the pointer. */
export const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

/** Saves the choice, then reloads so every animation starts or stops cleanly. */
export function setMotion(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    return;
  }
  window.location.reload();
}

/** Keeps the setting the system chose and stops showing the notice. */
export function keepMotionOff() {
  try {
    localStorage.setItem(KEY, "off");
  } catch {
    // Storage is blocked: the notice comes back next time.
  }
}
