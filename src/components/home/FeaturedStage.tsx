import { Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, ArrowUpRight, Pause, Play } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { FitTitle, GameArt, PainBar } from "@/components/GameArt";
import { LibraryControl } from "@/components/LibraryControl";
import { GAMES, getFloor, getGenreLabel, resolveGames } from "@/data/catalog";
import { carryArt } from "@/motion/carry-art";
import { ScrollTrigger, SplitText, gsap, setFloor, useMotion } from "@/motion/core";
import { finePointer, motionOn } from "@/motion/prefs";

const FEATURED = resolveGames([
  "elden-ring",
  "silksong",
  "baldurs-gate-3",
  "red-dead-redemption-2",
  "dragon-ball-sparking-zero",
  "stray",
]);
const SECONDS_PER_GAME = 7;
const INTRO_KEY = "gamelarp.intro";

function firstVisit(): boolean {
  try {
    if (sessionStorage.getItem(INTRO_KEY)) return false;
    sessionStorage.setItem(INTRO_KEY, "1");
    return true;
  } catch {
    return false;
  }
}
// Read once per page load, so the name only stretches across the screen on the first visit.
let showIntro = motionOn && firstVisit();

/** The home page's opening scene: one game's art across the whole screen, one title over it. */
export function FeaturedStage() {
  const root = useRef<HTMLElement>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(motionOn);
  const [allArt, setAllArt] = useState(false);
  const [intro] = useState(showIntro);
  const change = useRef<((from: number, to: number, forward: boolean) => void) | null>(null);
  const clock = useRef<gsap.core.Tween | null>(null);
  const at = useRef(0);

  const go = useCallback((to: number, forward = true) => {
    const next = (to + FEATURED.length) % FEATURED.length;
    if (next === at.current) return;
    change.current?.(at.current, next, forward);
    at.current = next;
    setIndex(next);
  }, []);

  // The other banners are only fetched once the page itself has loaded.
  useEffect(() => {
    showIntro = false;
    const load = () => setAllArt(true);
    if (document.readyState === "complete") {
      const timer = window.setTimeout(load, 600);
      return () => window.clearTimeout(timer);
    }
    window.addEventListener("load", load, { once: true });
    return () => window.removeEventListener("load", load);
  }, []);

  useEffect(() => {
    const game = FEATURED[index];
    if (game) setFloor(getFloor(game.slug));
  }, [index]);
  useEffect(() => () => setFloor(null), []);

  useMotion(root, () => {
    const el = root.current!;
    const q = gsap.utils.selector(el);
    const frames = q<HTMLElement>(".stage-img");
    const slides = q<HTMLElement>(".slide");
    const chars = slides.map(
      (slide) =>
        SplitText.create(slide.querySelector(".fit"), {
          type: "words,chars",
          mask: "chars",
          charsClass: "char",
        }).chars,
    );

    function enter(i: number, delay: number) {
      const slide = slides[i]!;
      const fit = slide.querySelector<HTMLElement>(".fit")!;
      return gsap
        .timeline({ delay })
        .fromTo(fit, { "--grow": 0.45 }, { "--grow": 1, duration: 1.1 }, 0)
        .fromTo(chars[i]!, { yPercent: 150 }, { yPercent: 0, stagger: 0.018, duration: 0.9 }, 0)
        .fromTo(
          slide.querySelectorAll(".slide-row > *"),
          { y: 28, autoAlpha: 0 },
          { y: 0, autoAlpha: 1, stagger: 0.07, duration: 0.8 },
          0.25,
        );
    }

    let running: gsap.core.Timeline | null = null;
    change.current = (from, to, forward) => {
      running?.progress(1);
      const side = forward ? 100 : 0;
      const other = 100 - side;
      gsap.set(frames, { zIndex: 0 });
      gsap.set(frames[from]!, { zIndex: 1, visibility: "visible" });
      gsap.set(frames[to]!, { zIndex: 2, visibility: "visible" });
      gsap.set(slides[from]!, { visibility: "visible" });
      running = gsap
        .timeline({
          defaults: { duration: 1.15, ease: "expo.inOut" },
          onComplete: () => {
            gsap.set([frames[from]!, slides[from]!], { clearProps: "visibility" });
            gsap.set(chars[from]!, { yPercent: 0 });
          },
        })
        .fromTo(
          frames[to]!,
          { clipPath: `inset(0% ${other}% 0% ${side}%)` },
          { clipPath: "inset(0% 0% 0% 0%)" },
          0,
        )
        .fromTo(
          frames[to]!.firstElementChild,
          { xPercent: forward ? 14 : -14, scale: 1.18 },
          { xPercent: 0, scale: 1 },
          0,
        )
        .fromTo(
          frames[from]!.firstElementChild,
          { xPercent: 0 },
          { xPercent: forward ? -10 : 10 },
          0,
        )
        .to(chars[from]!, { yPercent: -150, stagger: 0.01, duration: 0.5, ease: "power3.in" }, 0)
        .to(slides[from]!.querySelectorAll(".slide-row > *"), { autoAlpha: 0, duration: 0.3 }, 0)
        .add(enter(to, 0), 0.5);
    };

    // Opening: the name stretches across a dark screen, which lifts to show the first game.
    const curtain = el.querySelector<HTMLElement>(".intro");
    if (curtain) {
      gsap
        .timeline({ onComplete: () => gsap.set(curtain, { display: "none" }) })
        .fromTo(
          curtain.firstElementChild,
          { "--stretch": 50, autoAlpha: 0 },
          { "--stretch": 150, autoAlpha: 1, duration: 0.8, ease: "expo.inOut" },
        )
        .to(curtain, { clipPath: "inset(0% 0% 100% 0%)", duration: 0.8, ease: "expo.inOut" }, 0.75);
    }
    const start = curtain ? 1 : 0.05;
    gsap.from(q(".stage-art"), { scale: 1.2, duration: 1.8, delay: start - 0.05 });
    gsap.from(q(".stage-pitch, .stage-nav"), { autoAlpha: 0, y: 20, delay: start + 0.5 });
    enter(at.current, start);

    // Depth: the art sinks and the title climbs as the stage scrolls away.
    const scrub = { trigger: el, start: "top top", end: "bottom top", scrub: true };
    gsap.to(q(".stage-drift"), { yPercent: 16, ease: "none", scrollTrigger: scrub });
    gsap.to(q(".stage-slides"), { yPercent: -18, ease: "none", scrollTrigger: scrub });
    ScrollTrigger.create({
      trigger: el,
      start: "top top",
      end: "bottom 35%",
      onLeave: () => setFloor(null),
      onEnterBack: () => setFloor(getFloor(FEATURED[at.current]!.slug)),
    });

    if (!finePointer) return;
    const artX = gsap.quickTo(q(".stage-look"), "xPercent", { duration: 1.2, ease: "power3.out" });
    const artY = gsap.quickTo(q(".stage-look"), "yPercent", { duration: 1.2, ease: "power3.out" });
    const titleX = gsap.quickTo(q(".stage-slides"), "x", { duration: 1, ease: "power3.out" });
    const onMove = (e: PointerEvent) => {
      const x = e.clientX / window.innerWidth - 0.5;
      const y = e.clientY / window.innerHeight - 0.5;
      artX(x * -2.4);
      artY(y * -2.4);
      titleX(x * 18);
    };
    el.addEventListener("pointermove", onMove, { passive: true });
    return () => el.removeEventListener("pointermove", onMove);
  });

  // The bar in the current thumbnail is the clock: when it is full, the next game comes on.
  useMotion(root, () => {
    const el = root.current!;
    const bar = el.querySelector(".thumb[aria-current] i");
    const tween = gsap.fromTo(
      bar,
      { scaleX: 0 },
      {
        scaleX: 1,
        duration: SECONDS_PER_GAME,
        delay: 0.4,
        ease: "none",
        paused: !playing,
        onComplete: () => go(index + 1),
      },
    );
    clock.current = tween;
    const hold = () => tween.pause();
    const resume = () => {
      if (playing && !document.hidden && !el.matches(":hover, :focus-within")) tween.resume();
    };
    const watcher = new IntersectionObserver(
      ([entry]) => (entry?.isIntersecting ? resume() : hold()),
      { threshold: 0.4 },
    );
    watcher.observe(el);
    el.addEventListener("pointerenter", hold);
    el.addEventListener("pointerleave", resume);
    el.addEventListener("focusin", hold);
    el.addEventListener("focusout", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      watcher.disconnect();
      el.removeEventListener("pointerenter", hold);
      el.removeEventListener("pointerleave", resume);
      el.removeEventListener("focusin", hold);
      el.removeEventListener("focusout", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [index, playing, go]);

  // Swipe on touch screens.
  const swipe = useRef(0);

  return (
    <section
      ref={root}
      className="stage"
      aria-roledescription="carousel"
      aria-label="Featured games"
      onTouchStart={(e) => {
        swipe.current = e.touches[0]?.clientX ?? 0;
      }}
      onTouchEnd={(e) => {
        const moved = (e.changedTouches[0]?.clientX ?? 0) - swipe.current;
        if (Math.abs(moved) > 56) go(index + (moved < 0 ? 1 : -1), moved < 0);
      }}
    >
      {intro && (
        <div className="intro" aria-hidden="true">
          <span>GameLarp</span>
        </div>
      )}
      <div className="stage-art" aria-hidden="true">
        <div className="stage-drift">
          <div className="stage-look">
            {FEATURED.map((game, i) => (
              <div
                key={game.slug}
                className={i === index ? "stage-img on" : "stage-img"}
                data-art={i === index ? game.slug : undefined}
              >
                {(allArt || i === 0) && <GameArt game={game} kind="hero" sizes="165vh" eager />}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="wrap stage-body">
        <h1 className="stage-pitch">
          Find your next larp
          <span>{GAMES.length} games, rated by how much they hurt</span>
        </h1>
        <div className="stage-slides">
          {FEATURED.map((game, i) => (
            <article
              key={game.slug}
              className={i === index ? "slide on" : "slide"}
              inert={i !== index}
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${FEATURED.length}: ${game.title}`}
            >
              <h2 className="stage-title">
                <FitTitle>{game.title}</FitTitle>
              </h2>
              <div className="slide-row">
                <p className="slide-tag">{game.tagline}</p>
                <p className="meta">
                  <span>{game.genres.map(getGenreLabel).join(", ")}</span>
                  <span>{game.timeSink}</span>
                  <span>{game.year}</span>
                </p>
                <div className="boss">
                  <span>Pain level</span>
                  <PainBar key={i === index ? "on" : "off"} pain={game.pain} play />
                </div>
                <div className="btns">
                  <Link
                    className="btn"
                    data-magnetic=""
                    to="/games/$slug"
                    params={{ slug: game.slug }}
                    onClick={(e) =>
                      carryArt(e.currentTarget.closest(".stage") ?? e.currentTarget, game.slug)
                    }
                  >
                    See the game
                    <ArrowUpRight aria-hidden="true" />
                  </Link>
                  <LibraryControl gameSlug={game.slug} title={game.title} />
                </div>
              </div>
            </article>
          ))}
        </div>

        <div className="stage-nav">
          <div className="thumbs">
            {FEATURED.map((game, i) => (
              <button
                key={game.slug}
                type="button"
                className="thumb"
                aria-label={`Show ${game.title}`}
                aria-current={i === index ? "true" : undefined}
                onClick={() => go(i, i > index)}
              >
                <GameArt game={game} kind="cover" sizes="96px" eager />
                <i aria-hidden="true" />
              </button>
            ))}
          </div>
          <div className="stage-ctl">
            <button
              type="button"
              className="icon-btn"
              aria-label="Previous game"
              onClick={() => go(index - 1, false)}
            >
              <ArrowLeft aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Next game"
              onClick={() => go(index + 1)}
            >
              <ArrowRight aria-hidden="true" />
            </button>
            {motionOn && (
              <button
                type="button"
                className="icon-btn"
                aria-label={playing ? "Stop changing games" : "Keep changing games"}
                onClick={() => setPlaying((p) => !p)}
              >
                {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
