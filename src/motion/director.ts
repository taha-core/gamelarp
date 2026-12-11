/**
 * Desktop animations, with GSAP 3. Loaded only when MOTION_QUERY matches (see main.tsx), so
 * phones and visitors who prefer reduced motion never download GSAP.
 *
 * It works on the page as rendered, without touching the React components:
 *  - a MutationObserver on <main> spots each new page (its .hero, .page-head or .game-hero)
 *    and new content (cards, panels…) before the browser paints them;
 *  - each new page gets an intro: the title splits into words that rise in, the rest follows;
 *  - sections and cards fade up as they scroll into view;
 *  - game cards lift and tilt toward the mouse, genre tiles lift;
 *  - [data-count] numbers count up whenever they change;
 *  - the home collage floats, banners drift with the scroll, the background glow breathes.
 *
 * Nothing is ever left hidden: a reveal also fires on keyboard focus, and if the media query
 * stops matching (window narrowed, reduced motion switched on) everything is put back.
 * SplitText rewrites each page title's DOM, so titles must be static text: pages whose title
 * changes with the URL remount instead (remountDeps in games.$slug.tsx and genres.$genre.tsx).
 */
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { MOTION_QUERY } from "./query";

gsap.registerPlugin(ScrollTrigger, SplitText);

const HERO = ".hero, .page-head, .game-hero";

/** Below-the-fold pieces that fade up when scrolled into view. */
const REVEAL = [
  "main .title",
  "main .ticker",
  "main .tiles .tile",
  "main .picks .panel",
  "main .cta",
  "main .stat-row .glass",
  "main .cols > div > .panel",
  "main .cols aside > *",
  "main .grid .card",
  "main .strip .card",
  "main .filters",
  "main .gl-stats",
  "main .gl-toolbar",
  "main .gl-empty",
  "footer .foot > *",
  "footer .copy",
].join(", ");

/** Marks elements GSAP is moving; their CSS transitions are off meanwhile (styles.css). */
const TWEENING = "gl-tw";
const CLEAR = "transform,opacity,visibility";

/**
 * @param intro play the intro for the page on screen now. False when the animations switch on
 *   later (the window was made wider), so what is already showing doesn't vanish and replay.
 */
export function startMotion({ intro }: { intro: boolean }): void {
  whenMainExists((main) => {
    const root = document.documentElement;
    let active = false;
    let calm = !intro;
    gsap.matchMedia().add(MOTION_QUERY, () => {
      active = true;
      const cleanup = run(main, calm);
      calm = true; // switched off and on again later: don't replay either
      return cleanup;
    });
    // The query may have stopped matching while this file loaded.
    if (!active) root.classList.remove("gl-anim-wait");
  });
}

function inView(el: Element): boolean {
  const r = el.getBoundingClientRect();
  return r.bottom > 0 && r.top < window.innerHeight;
}

/** The chunk can arrive before React has rendered the layout. */
function whenMainExists(start: (main: HTMLElement) => void) {
  const main = document.getElementById("main");
  if (main) return start(main);
  const observer = new MutationObserver(() => {
    const found = document.getElementById("main");
    if (!found) return;
    observer.disconnect();
    start(found);
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

/**
 * Sets everything up; returns the function that takes it all down again. When `calm`, the page
 * on screen is left as it is: no intro, and nothing in view is hidden for a reveal.
 */
function run(main: HTMLElement, calm: boolean): () => void {
  const root = document.documentElement;
  root.classList.add("gl-anim");

  const seen = new WeakSet<Element>();
  let page: { hero: Element; ctx: gsap.Context } | null = null;

  // ----------------------------------------------------------------- scroll reveals
  const io = new IntersectionObserver((entries) => {
    const shown = entries.filter((e) => e.isIntersecting).map((e) => e.target);
    if (!shown.length) return;
    shown.forEach((el) => io.unobserve(el));
    gsap.to(shown, {
      autoAlpha: 1,
      y: 0,
      duration: 0.6,
      ease: "power3.out",
      stagger: 0.07,
      clearProps: CLEAR,
      onComplete: () => shown.forEach((el) => el.classList.remove(TWEENING)),
    });
  });

  function hideForReveal(el: Element) {
    if (seen.has(el) || page?.hero.contains(el)) return;
    seen.add(el);
    if (calm && inView(el)) return;
    el.classList.add(TWEENING);
    gsap.set(el, { autoAlpha: 0, y: 34 });
    io.observe(el);
  }

  function showNow(el: Element) {
    io.unobserve(el);
    gsap.killTweensOf(el);
    el.classList.remove(TWEENING);
    gsap.set(el, { clearProps: CLEAR });
  }

  // ----------------------------------------------------------------- count-ups
  const counted = new WeakMap<Element, number>();
  const counting = new Map<Element, gsap.core.Tween>();

  function countUp(el: HTMLElement) {
    const to = Number(el.dataset["count"]);
    const text = el.firstChild;
    if (!Number.isFinite(to) || !(text instanceof Text)) return;
    const from = counted.get(el);
    counted.set(el, to);
    counting.get(el)?.kill();
    counting.delete(el);
    if ((from ?? 0) === to) return;
    // Writes the same text node React updates, so the two never fight over it; the last
    // frame writes whatever value React holds by then.
    const proxy = { v: from ?? 0 };
    const tween = gsap.to(proxy, {
      v: to,
      duration: 0.9,
      delay: from !== undefined ? 0 : page?.hero.contains(el) ? 1.4 : 0.3,
      ease: "power2.out",
      onUpdate: () => {
        text.nodeValue = String(Math.round(proxy.v));
      },
      onComplete: () => {
        text.nodeValue = el.dataset["count"] ?? String(to);
        counting.delete(el);
      },
    });
    counting.set(el, tween);
  }

  // ----------------------------------------------------------------- page intros
  const all = (scope: Element, sel: string) => Array.from(scope.querySelectorAll(sel));

  function splitWords(h1: Element | null): Element[] {
    if (!h1) return [];
    return SplitText.create(h1, { type: "words", wordsClass: "gl-w", aria: "auto" }).words;
  }

  function from(
    tl: gsap.core.Timeline,
    targets: Element[],
    vars: gsap.TweenVars,
    position?: gsap.Position,
  ) {
    if (targets.length) tl.from(targets, vars, position);
  }

  function homeIntro(hero: Element) {
    const tl = gsap.timeline();
    const imgs = all(hero, ".collage img");
    const stickers = all(hero, ".collage .sticker");
    from(tl, all(hero, ".hero-grid > div > .sticker"), {
      y: -30,
      rotation: -14,
      autoAlpha: 0,
      duration: 0.6,
      ease: "back.out(2)",
      clearProps: CLEAR,
    });
    from(
      tl,
      splitWords(hero.querySelector("h1")),
      {
        y: 70,
        rotationX: -70,
        autoAlpha: 0,
        transformOrigin: "50% 100%",
        transformPerspective: 600,
        duration: 0.8,
        stagger: 0.12,
        ease: "power4.out",
      },
      "-=0.3",
    );
    from(
      tl,
      all(hero, ".lead"),
      { y: 24, autoAlpha: 0, duration: 0.7, ease: "power2.out", clearProps: CLEAR },
      "-=0.35",
    );
    from(
      tl,
      all(hero, ".btns .btn"),
      {
        y: 26,
        scale: 0.8,
        autoAlpha: 0,
        duration: 0.6,
        stagger: 0.12,
        ease: "back.out(1.7)",
        clearProps: CLEAR,
      },
      "-=0.4",
    );
    from(
      tl,
      all(hero, ".stats > div"),
      { x: -30, autoAlpha: 0, duration: 0.6, stagger: 0.1, ease: "power3.out", clearProps: CLEAR },
      "-=0.4",
    );
    from(
      tl,
      imgs,
      { y: 120, scale: 0.8, autoAlpha: 0, duration: 1, stagger: 0.15, ease: "power4.out" },
      0.3,
    );
    from(tl, stickers, { scale: 0, duration: 0.7, stagger: 0.18, ease: "back.out(2.5)" }, "-=0.5");
    tl.add(() => {
      // The artwork floats once it has landed.
      imgs.forEach((img, i) =>
        gsap.to(img, {
          y: "-=14",
          rotation: "+=1.5",
          duration: 3 + i * 0.6,
          delay: i * 0.4,
          repeat: -1,
          yoyo: true,
          ease: "sine.inOut",
        }),
      );
      stickers.forEach((sticker, i) =>
        gsap.to(sticker, {
          y: "+=8",
          duration: 2.2 + i * 0.5,
          repeat: -1,
          yoyo: true,
          ease: "sine.inOut",
        }),
      );
    });
    const collage = hero.querySelector(".collage");
    if (collage) {
      gsap.to(collage, {
        yPercent: -10,
        ease: "none",
        scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: 0.6 },
      });
    }
  }

  function headerIntro(hero: Element) {
    const tl = gsap.timeline();
    from(tl, all(hero, ".sticker"), {
      y: -24,
      rotation: -12,
      autoAlpha: 0,
      duration: 0.5,
      ease: "back.out(2)",
      clearProps: CLEAR,
    });
    from(
      tl,
      splitWords(hero.querySelector("h1")),
      {
        y: 50,
        rotationX: -60,
        autoAlpha: 0,
        transformOrigin: "50% 100%",
        transformPerspective: 600,
        duration: 0.7,
        stagger: 0.09,
        ease: "power4.out",
      },
      "-=0.2",
    );
    from(
      tl,
      all(hero, ".chips, .lead, .btns > *, .gl-auth-pitch li, .gl-auth-card"),
      { y: 24, autoAlpha: 0, duration: 0.55, stagger: 0.08, ease: "power2.out", clearProps: CLEAR },
      "-=0.4",
    );
    // Game banners settle in, then drift slower than the page as it scrolls.
    const banner = hero.matches(".game-hero") ? hero.querySelector(":scope > img") : null;
    if (banner) {
      gsap.from(banner, { scale: 1.15, duration: 1.6, ease: "power2.out" });
      gsap.to(banner, {
        yPercent: 14,
        ease: "none",
        scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: true },
      });
    }
    gsap.fromTo(
      main,
      { y: 14, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.45, ease: "power2.out", clearProps: "transform,opacity" },
    );
  }

  // ----------------------------------------------------------------- watching the page
  function scan() {
    if (main.firstElementChild) root.classList.remove("gl-anim-wait");
    const hero = main.querySelector(HERO);
    if (hero && hero !== page?.hero) {
      page?.ctx.revert();
      const intro = calm ? () => undefined : hero.matches(".hero") ? homeIntro : headerIntro;
      page = { hero, ctx: gsap.context(() => intro(hero)) };
      ScrollTrigger.refresh();
    }
    document.querySelectorAll(REVEAL).forEach(hideForReveal);
    main.querySelectorAll<HTMLElement>("[data-count]").forEach((el) => {
      if (calm) counted.set(el, Number(el.dataset["count"]));
      else if (counted.get(el) !== Number(el.dataset["count"])) countUp(el);
    });
    calm = false; // only the page that was already showing
  }

  const observer = new MutationObserver(scan);
  observer.observe(main, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-count"],
  });
  scan();

  // ----------------------------------------------------------------- hover: lift and tilt
  let current: HTMLElement | null = null;
  const hoverable = (target: EventTarget | null) =>
    target instanceof Element ? target.closest<HTMLElement>("a.card, .tile") : null;
  const within = (el: Element, other: EventTarget | null) =>
    other instanceof Node && el.contains(other);

  function enter(el: HTMLElement) {
    if (el.classList.contains(TWEENING)) return;
    current = el;
    gsap.to(el, {
      y: -6,
      scale: 1.02,
      rotation: el.classList.contains("tile") ? -1.5 : 0,
      transformPerspective: 800,
      duration: 0.3,
      ease: "power2.out",
      overwrite: "auto",
    });
  }
  function leave(el: HTMLElement) {
    current = null;
    gsap.to(el, {
      y: 0,
      scale: 1,
      rotation: 0,
      rotationX: 0,
      rotationY: 0,
      duration: 0.45,
      ease: "power3.out",
      overwrite: "auto",
      clearProps: "transform",
    });
  }
  const onOver = (e: MouseEvent) => {
    const el = hoverable(e.target);
    if (el && el !== current && !within(el, e.relatedTarget)) enter(el);
  };
  const onOut = (e: MouseEvent) => {
    const el = hoverable(e.target);
    if (el && el === current && !within(el, e.relatedTarget)) leave(el);
  };
  const onMove = (e: MouseEvent) => {
    if (!current?.classList.contains("card")) return;
    const r = current.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    gsap.to(current, {
      rotationY: (px - 0.5) * 10,
      rotationX: (0.5 - py) * 8,
      duration: 0.35,
      ease: "power2.out",
      overwrite: "auto",
    });
  };
  // Keyboard users: show anything still waiting to be revealed, and lift focused cards.
  const onFocusIn = (e: FocusEvent) => {
    for (let node = e.target as Element | null; node; node = node.parentElement) {
      if (node.classList.contains(TWEENING) && seen.has(node)) showNow(node);
    }
    const el = hoverable(e.target);
    if (el && el === e.target) enter(el);
  };
  const onFocusOut = (e: FocusEvent) => {
    const el = hoverable(e.target);
    if (el && el === e.target && el === current) leave(el);
  };
  document.addEventListener("mouseover", onOver);
  document.addEventListener("mouseout", onOut);
  document.addEventListener("mousemove", onMove, { passive: true });
  document.addEventListener("focusin", onFocusIn);
  document.addEventListener("focusout", onFocusOut);

  // ----------------------------------------------------------------- background glow
  const blobs = document.querySelector(".blobs");
  const drift = blobs
    ? gsap.to(blobs, {
        x: 26,
        y: -18,
        scale: 1.08,
        duration: 18,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
      })
    : null;

  return () => {
    observer.disconnect();
    io.disconnect();
    document.removeEventListener("mouseover", onOver);
    document.removeEventListener("mouseout", onOut);
    document.removeEventListener("mousemove", onMove);
    document.removeEventListener("focusin", onFocusIn);
    document.removeEventListener("focusout", onFocusOut);
    page?.ctx.revert();
    page = null;
    document.querySelectorAll(`.${TWEENING}`).forEach(showNow);
    counting.forEach((tween) => tween.progress(1));
    if (current) gsap.set(current, { clearProps: "transform" });
    if (drift && blobs) {
      drift.kill();
      gsap.set(blobs, { clearProps: "transform" });
    }
    root.classList.remove("gl-anim", "gl-anim-wait");
  };
}
