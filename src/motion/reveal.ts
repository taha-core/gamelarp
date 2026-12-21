import { ScrollTrigger, SplitText, gsap } from "./core";

/**
 * Scroll reveals for a whole page, driven by attributes in the markup:
 *   data-split          a heading whose lines rise out of a mask
 *   data-clip           a picture that opens like a shutter while the image inside settles
 *   data-rise           a group whose children come up one after another
 *   data-cards          a grid of cards, revealed row by row
 *   data-count="42"     a number that counts up
 *   data-drift="-12"    something that moves at its own speed while scrolling (percent of itself)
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
      defaults: { duration: 1.3, ease: "expo.inOut" },
    });
    timeline.fromTo(el, { clipPath: "inset(100% 0% 0% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)" });
    const img = el.querySelector("img");
    if (img) timeline.from(img, { scale: 1.35 }, 0);
  }

  for (const el of gsap.utils.toArray<HTMLElement>("[data-rise]")) {
    gsap.from(el.children, {
      y: 48,
      autoAlpha: 0,
      stagger: 0.07,
      scrollTrigger: { trigger: el, start: "top 90%", once: true },
    });
  }

  for (const grid of gsap.utils.toArray<HTMLElement>("[data-cards]")) {
    const cards = gsap.utils.toArray<HTMLElement>(grid.children);
    gsap.set(cards, { autoAlpha: 0, y: 72, rotationX: -14, transformPerspective: 900 });
    ScrollTrigger.batch(cards, {
      start: "top 96%",
      once: true,
      onEnter: (batch) =>
        gsap.to(batch, {
          autoAlpha: 1,
          y: 0,
          rotationX: 0,
          stagger: 0.06,
          overwrite: true,
          clearProps: "transform,opacity,visibility",
        }),
    });
  }

  for (const el of gsap.utils.toArray<HTMLElement>("[data-count]")) {
    const end = Number(el.dataset["count"]);
    const value = { n: 0 };
    gsap.to(value, {
      n: end,
      duration: 1.6,
      ease: "power3.out",
      onUpdate: () => {
        el.textContent = String(Math.round(value.n));
      },
      scrollTrigger: { trigger: el, start: "top 94%", once: true },
    });
  }

  for (const el of gsap.utils.toArray<HTMLElement>("[data-drift]")) {
    const amount = Number(el.dataset["drift"]);
    gsap.fromTo(
      el,
      { yPercent: -amount },
      {
        yPercent: amount,
        ease: "none",
        scrollTrigger: { trigger: el, start: "top bottom", end: "bottom top", scrub: true },
      },
    );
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
