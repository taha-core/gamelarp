import { gsap } from "./core";

/**
 * The character rises from behind the title, then steps in front of its last letters: the
 * part below the title's upper edge stays cut off until it has nearly arrived.
 */
export function stepIn(timeline: gsap.core.Timeline, scene: Element, title: Element, at = 0) {
  const figure = scene.querySelector<HTMLElement>(".character");
  if (!figure) return;
  const box = figure.getBoundingClientRect();
  const below = ((box.bottom - title.getBoundingClientRect().top) / box.height) * 100;
  const hidden = Math.round(gsap.utils.clamp(0, 100, below));
  timeline
    .fromTo(
      figure,
      { clipPath: `inset(-20% -20% ${hidden}% -20%)` },
      {
        clipPath: "inset(-20% -20% -5% -20%)",
        duration: 0.24,
        ease: "power2.inOut",
        clearProps: "clipPath",
      },
      at + 0.24,
    )
    .fromTo(
      figure.firstElementChild,
      { yPercent: 34 },
      { yPercent: 0, duration: 0.5, ease: "power3.out" },
      at,
    );
  // Only some characters have a part that swings, like a cape.
  const loose = figure.querySelectorAll(".loose");
  if (loose.length > 0) {
    timeline.fromTo(
      loose,
      { rotation: 5, xPercent: 3 },
      { rotation: 0, xPercent: 0, duration: 0.8, ease: "power2.out" },
      at + 0.08,
    );
  }
}
