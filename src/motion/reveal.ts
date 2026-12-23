import { ScrollTrigger, SplitText, gsap } from "./core";

/**
 * Scroll reveals for a whole page, driven by attributes in the markup:
 *   data-split          a heading whose lines rise out of a mask
 *   data-clip           a picture that opens like a shutter while the image inside settles
 *   data-rise           a group whose children come up one after another
 *   data-cards          a grid of cards, revealed row by row
 *   data-count="42"     a number that counts up
 *
 * What waits for its turn is see-through and never visibility: hidden, which would take its links
 * away from the Tab key. Focus scrolls to them, and that brings them up.
 */
export function revealPage() {
  for (const el of gsap.utils.toArray<HTMLElement>("[data-split]")) {
    SplitText.create(el, {
      type: "lines",
      mask: "lines",
      linesClass: "line",
      autoSplit: true,
      onSplit: (split) =>
        gsap.from(split.lines, {
          yPercent: 115,
          stagger: 0.09,
          scrollTrigger: { trigger: el, start: "top 92%", once: true },
        }),
    });
  }

  for (const el of gsap.utils.toArray<HTMLElement>("[data-clip]")) {
    const timeline = gsap.timeline({
      scrollTrigger: { trigger: el, start: "top 90%", once: true },
      defaults: { duration: 0.8, ease: "expo.inOut" },
    });
    timeline.fromTo(el, { clipPath: "inset(100% 0% 0% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)" });
    const img = el.querySelector("img");
    if (img) timeline.from(img, { scale: 1.08 }, 0);
  }

  for (const el of gsap.utils.toArray<HTMLElement>("[data-rise]")) {
    gsap.from(el.children, {
      y: 16,
      opacity: 0,
      stagger: 0.07,
      scrollTrigger: { trigger: el, start: "top 90%", once: true },
    });
  }

  for (const grid of gsap.utils.toArray<HTMLElement>("[data-cards]")) {
    const cards = gsap.utils.toArray<HTMLElement>(grid.children);
    gsap.set(cards, { opacity: 0, y: 16 });
    ScrollTrigger.batch(cards, {
      start: "top 96%",
      once: true,
      onEnter: (batch) =>
        gsap.to(batch, {
          opacity: 1,
          y: 0,
          stagger: 0.06,
          overwrite: true,
          clearProps: "transform,opacity",
        }),
    });
  }

  for (const el of gsap.utils.toArray<HTMLElement>("[data-count]")) {
    const end = Number(el.dataset["count"]);
    const value = { n: 0 };
    gsap.to(value, {
      n: end,
      duration: 1,
      ease: "power3.out",
      onUpdate: () => {
        el.textContent = String(Math.round(value.n));
      },
      scrollTrigger: { trigger: el, start: "top 94%", once: true },
    });
  }
}

/** Finishes every entrance on screen at once, for a page the player has come back to. */
export function skipReveals() {
  for (const trigger of ScrollTrigger.getAll()) {
    const el = trigger.trigger;
    if (!trigger.vars.once || !el || el.getBoundingClientRect().top > window.innerHeight) continue;
    // Card grids (ScrollTrigger.batch) have no animation yet, only their hidden starting state.
    if (trigger.animation) trigger.animation.progress(1);
    else gsap.set(el, { clearProps: "all" });
    trigger.kill();
  }
}
