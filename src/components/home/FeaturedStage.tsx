import { Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUpRight, Pause, Play } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { FitTitle, GameArt, PainBar } from "@/components/GameArt";
import { LibraryControl } from "@/components/LibraryControl";
import { Atmosphere, Character, PosterArt } from "@/components/Poster";
import { CATALOG, GAMES, getGenreLabel, resolveGames, type Game } from "@/data/catalog";
import { LINEUP } from "@/data/lineup";
import { cutoutOf, posterOf, titleStyle } from "@/data/posters";
import { carryArt } from "@/motion/carry-art";
import { ribbon, setGame, useScene } from "@/motion/backdrop";
import { ScrollTrigger, SplitText, gsap, useMotion } from "@/motion/core";
import { glaze, type Glass } from "@/motion/glass";
import { driftWithPointer } from "@/motion/pointer";
import { finePointer, motionOn } from "@/motion/prefs";
import { stepIn } from "@/motion/step-in";

const live = new Set(GAMES.map((game) => game.slug));
const picked = resolveGames(CATALOG.featured ?? LINEUP).filter((game) => live.has(game.slug));
// The scene can't be empty, even when somebody archived all of its games.
const FEATURED = picked.length > 0 ? picked : GAMES.slice(0, 1);
const SECONDS_PER_GAME = 7;
/** How long a banner may take to arrive before its slide comes on without it. */
const PATIENCE = 4000;

/** The home page's opening scene: one game's art across the whole screen, one title over it. */
export function FeaturedStage() {
  const root = useRef<HTMLElement>(null);
  /** The game that was asked for: its thumbnail lights up at once. */
  const [target, setTarget] = useState(0);
  /** The game on screen, which follows as soon as its art can be drawn. */
  const [index, setIndex] = useState(0);
  const [fetched, setFetched] = useState([0]);
  /** Games whose background or character didn't load: they go back to the plain banner. */
  const [lost, setLost] = useState<string[]>([]);
  const [playing, setPlaying] = useState(motionOn);
  const change = useRef<((from: number, to: number, forward: boolean) => void) | null>(null);
  const at = useRef(0);
  const way = useRef(true);

  const fetchArt = useCallback((i: number) => {
    setFetched((have) => (have.includes(i) ? have : [...have, i]));
  }, []);

  const go = useCallback(
    (to: number, forward = true) => {
      const next = (to + FEATURED.length) % FEATURED.length;
      way.current = forward;
      setTarget(next);
      fetchArt(next);
    },
    [fetchArt],
  );

  // A slide comes on once its pictures are decoded, so it never wipes to a blank screen. Picking
  // another game meanwhile drops this one: the last pick wins.
  useEffect(() => {
    if (target === at.current) return;
    let dropped = false;
    const pictures = root.current!.querySelectorAll<HTMLImageElement>(
      `.stage-img[data-slide="${target}"] img, .slide[data-slide="${target}"] .character img`,
    );
    const waited = new Promise((resolve) => window.setTimeout(resolve, PATIENCE));
    const decoded = Promise.allSettled([...pictures].map((img) => img.decode()));
    void Promise.race([decoded, waited]).then(() => {
      // With one of its layers missing the scene is about to change to the banner: wait for that.
      const broken = [...pictures].some(
        (img) => img.closest(".behind, .character") && img.complete && !img.naturalWidth,
      );
      if (dropped || broken) return;
      change.current?.(at.current, target, way.current);
      at.current = target;
      setIndex(target);
    });
    return () => {
      dropped = true;
    };
  }, [target, lost]);

  // The first banner has the connection to itself; after that, always the one that comes next.
  useEffect(() => {
    const load = () => fetchArt((index + 1) % FEATURED.length);
    if (document.readyState === "complete") {
      const timer = window.setTimeout(load, 600);
      return () => window.clearTimeout(timer);
    }
    window.addEventListener("load", load, { once: true });
    return () => window.removeEventListener("load", load);
  }, [index, fetchArt]);

  useEffect(() => {
    const game = FEATURED[index];
    if (game) setGame(game.slug);
  }, [index]);
  useEffect(() => () => setGame(null), []);

  useMotion(root, (context) => {
    const el = root.current!;
    const q = gsap.utils.selector(el);
    const frames = q<HTMLElement>(".stage-img");
    const slides = q<HTMLElement>(".slide");
    // Split when a change needs them: doing all six first would keep the first game waiting.
    const split: Element[][] = [];
    const wordsOf = (i: number): Element[] => {
      if (!split[i]) {
        context.add(() => {
          split[i] = SplitText.create(slides[i]!.querySelector(".fit"), {
            type: "words",
            mask: "words",
            wordsClass: "word",
          }).words;
        });
      }
      return split[i]!;
    };

    /** Title, then caption; the character rises from behind the title and steps in front. */
    function enter(i: number) {
      const slide = slides[i]!;
      const fit = slide.querySelector<HTMLElement>(".fit")!;
      const timeline = gsap.timeline({ defaults: { ease: "power3.out" } });
      if (slide.dataset["effect"] === "dust") {
        fit.classList.add("stroked");
        timeline.fromTo(
          fit,
          { "--stroke": 100 },
          {
            "--stroke": 0,
            duration: 0.5,
            ease: "power1.inOut",
            onComplete: () => fit.classList.remove("stroked"),
          },
          0,
        );
      } else {
        timeline.fromTo(
          wordsOf(i),
          { yPercent: 150 },
          { yPercent: 0, stagger: 0.05, duration: 0.42 },
          0,
        );
      }
      timeline.fromTo(
        slide.querySelectorAll(".slide-row > *"),
        { y: 12, autoAlpha: 0 },
        { y: 0, autoAlpha: 1, stagger: 0.04, duration: 0.3 },
        0.12,
      );
      stepIn(timeline, slide, fit);
      return timeline;
    }

    // Opening: the whole scene is there from the first frame. The picture settles, the title widens
    // and the character comes forward, and nothing has to be waited for.
    const first = slides[at.current]!;
    const title = first.querySelector<HTMLElement>(".fit")!;
    gsap.from(q(".stage-art"), { scale: 1.06, duration: 1.2 });
    let running = gsap
      .timeline()
      .fromTo(title, { "--grow": 0.45 }, { "--grow": 1, duration: 1.1, ease: "expo.out" }, 0);
    stepIn(running, first, title);
    change.current = (from, to, forward) => {
      // A change in the middle of another one starts from where that one was going.
      running.progress(1);
      const side = forward ? 100 : 0;
      const old = slides[from]!;
      gsap.set(frames, { zIndex: 0 });
      gsap.set(frames[from]!, { zIndex: 1, visibility: "visible" });
      gsap.set(frames[to]!, { zIndex: 2, visibility: "visible" });
      gsap.set(old, { visibility: "visible" });
      running = gsap
        .timeline({
          onComplete: () => {
            gsap.set([frames[from]!, frames[to]!, old], { clearProps: "visibility" });
            gsap.set(wordsOf(from), { yPercent: 0 });
            // A game whose cutout is missing has no character.
            const character = old.querySelector(".character-in");
            if (character) gsap.set(character, { clearProps: "all" });
          },
        })
        .to(wordsOf(from), { yPercent: -150, duration: 0.2, ease: "power2.in" }, 0)
        .to(
          old.querySelectorAll(".slide-row > *, .character-in"),
          { autoAlpha: 0, duration: 0.14, ease: "none" },
          0,
        )
        .fromTo(
          frames[to]!,
          { clipPath: `inset(0% ${100 - side}% 0% ${side}%)` },
          { clipPath: "inset(0% 0% 0% 0%)", duration: 0.5, ease: "power3.inOut" },
          0.06,
        )
        .fromTo(
          frames[to]!.firstElementChild,
          { xPercent: forward ? 6 : -6, scale: 1.08 },
          // Still settling when the character stands: the background is further away.
          { xPercent: 0, scale: 1, duration: 1.1, ease: "power3.out" },
          0.1,
        )
        .set(frames[from]!, { visibility: "hidden" }, 0.56) // covered from here on
        .add(enter(to), 0.2);
    };

    ScrollTrigger.create({
      trigger: el,
      start: "top top",
      end: "bottom 35%",
      onLeave: () => setGame(null),
      onEnterBack: () => setGame(FEATURED[at.current]!.slug),
    });
    const stopDrift = driftWithPointer(el, el.querySelector<HTMLElement>(".drift")!);
    return () => {
      change.current = null;
      running.kill();
      stopDrift();
    };
  });

  // The bar in the current thumbnail is the clock: when it is full, the next game comes on.
  useMotion(root, () => {
    const el = root.current!;
    const bar = el.querySelector(".thumb[aria-current] i");
    if (!bar) return;
    // Nobody loses the game they picked: it stands still while somebody points at the scene, is in
    // it with the keyboard or has one of its menus open.
    const held = () =>
      (finePointer && el.matches(":hover")) ||
      el.querySelector(":focus-visible, [aria-expanded='true']") !== null;
    const tween = gsap.fromTo(
      bar,
      { scaleX: 0 },
      {
        scaleX: 1,
        duration: SECONDS_PER_GAME,
        delay: 0.4,
        ease: "none",
        paused: !playing || held(),
        onComplete: () => go(target + 1),
      },
    );
    const hold = () => tween.pause();
    const resume = () => {
      if (playing && !document.hidden && !held()) tween.resume();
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
  }, [target, playing, go]);

  useScene(root);

  // Swipe on touch screens. Mostly sideways, or it is somebody scrolling down the page.
  const swipe = useRef({ x: 0, y: 0 });

  const characterOf = (game: Game) => (lost.includes(game.slug) ? undefined : cutoutOf(game));
  const loseArt = (game: Game) => () => setLost((games) => [...games, game.slug]);

  return (
    <section
      ref={root}
      className="stage"
      aria-roledescription="carousel"
      aria-label="Featured games"
      style={{ "--glow": posterOf(FEATURED[target]!)?.accent } as CSSProperties}
      onTouchStart={(e) => {
        const { clientX: x, clientY: y } = e.touches[0]!;
        swipe.current = { x, y };
      }}
      onTouchEnd={(e) => {
        const { clientX, clientY } = e.changedTouches[0]!;
        const moved = clientX - swipe.current.x;
        const deliberate = Math.abs(moved) > Math.abs(clientY - swipe.current.y) * 1.5;
        if (deliberate && Math.abs(moved) > 56) go(target + (moved < 0 ? 1 : -1), moved < 0);
      }}
    >
      <div className="stage-art" aria-hidden="true">
        <div className="drift">
          {FEATURED.map((game, i) => (
            <div
              key={game.slug}
              className={i === index ? "stage-img on" : "stage-img"}
              data-slide={i}
              data-art={i === index ? game.slug : undefined}
            >
              {fetched.includes(i) && (
                <>
                  <PosterArt game={game} cut={characterOf(game)} onLost={loseArt(game)} />
                  <Atmosphere
                    game={game}
                    cut={characterOf(game)}
                    live={i === index}
                    paused={!playing}
                  />
                </>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="wrap stage-body">
        <div className="stage-top">
          <h1 className="stage-pitch">
            Find your next larp
            <span>{GAMES.length} games, rated by how much they hurt</span>
          </h1>
          {!CATALOG.hidden?.includes("picks") && (
            <Link
              className="btn sm ghost"
              to="/"
              hash="picks"
              // The router scrolls there. The keyboard has to come along.
              onClick={() => document.getElementById("picks")?.focus({ preventScroll: true })}
            >
              Quick picks
              <ArrowDown aria-hidden="true" />
            </Link>
          )}
        </div>
        <div className="stage-slides">
          {FEATURED.map((game, i) => (
            <article
              key={game.slug}
              className={i === index ? "slide on" : "slide"}
              data-slide={i}
              data-effect={posterOf(game)?.effect}
              inert={i !== index}
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${FEATURED.length}: ${game.title}`}
            >
              <h2 className="stage-title" style={titleStyle(game, characterOf(game))}>
                <FitTitle>{game.title}</FitTitle>
              </h2>
              {fetched.includes(i) && characterOf(game) && (
                <Character game={game} cut={characterOf(game)!} onLost={loseArt(game)} />
              )}
              <div className="slide-row">
                <p className="slide-tag">{game.tagline}</p>
                <p className="meta">
                  <span>{game.genres.map(getGenreLabel).join(", ")}</span>
                  <span>{game.timeSink}</span>
                  <span>{game.year}</span>
                </p>
                <div className="boss">
                  <span>Pain level</span>
                  <PainBar pain={game.pain} play={i === index} />
                </div>
                <div className="btns">
                  <Link
                    className="btn"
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
          <div className="dock" style={{ "--n": FEATURED.length } as CSSProperties}>
            <DockGlass target={target} />
            <div className="thumbs">
              {FEATURED.map((game, i) => (
                <button
                  key={game.slug}
                  type="button"
                  className="thumb"
                  aria-label={`Show ${game.title}`}
                  aria-current={i === target ? "true" : undefined}
                  onPointerEnter={() => fetchArt(i)}
                  onFocus={() => fetchArt(i)}
                  onClick={() => go(i, i > target)}
                >
                  <i aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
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
    </section>
  );
}

/**
 * What the dock looks like: the covers and the lens over the chosen one. The buttons lie on top of
 * it, so names, focus rings and the clock stay out of the glass.
 */
function DockGlass({ target }: { target: number }) {
  const root = useRef<HTMLDivElement>(null);
  const lens = useRef<HTMLDivElement>(null);
  const tray = useRef<HTMLCanvasElement>(null);
  const glass = useRef<Glass>(null);
  const first = useRef(true);

  // The lens leaves at once, from wherever it is; the slide itself waits for its art.
  useLayoutEffect(() => {
    const duration = motionOn && !first.current ? 0.32 : 0;
    first.current = false;
    const slide = gsap.to(lens.current, {
      "--at": target,
      duration,
      ease: "power3.inOut",
      overwrite: true,
      onUpdate: () => glass.current?.moved(),
    });
    const aim = () => {
      const box = root.current!.children[target + 1]!.getBoundingClientRect(); // after the tray
      ribbon.x = (box.left + box.width / 2) / window.innerWidth;
      glass.current?.moved();
    };
    aim();
    window.addEventListener("resize", aim);
    return () => {
      window.removeEventListener("resize", aim);
      slide.kill();
    };
  }, [target]);

  // The glass, for as long as the dock is on screen. Phones keep the lighter lens.
  useEffect(() => {
    if (!finePointer) return;
    // The glass sees white where nothing lies behind it, so the tray is a picture too.
    const pen = tray.current!.getContext("2d")!;
    pen.fillStyle = getComputedStyle(tray.current!).backgroundColor;
    pen.fillRect(0, 0, 1, 1);
    const remove = () => {
      glass.current?.remove();
      glass.current = null;
    };
    const watcher = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) glass.current ??= glaze(root.current!, lens.current!);
      else remove();
    });
    watcher.observe(root.current!);
    return () => {
      watcher.disconnect();
      remove();
    };
  }, []);

  return (
    <div className="dock-art" ref={root} aria-hidden="true">
      <canvas className="dock-tray" ref={tray} width={1} height={1} />
      {FEATURED.map((game) => (
        <GameArt key={game.slug} game={game} kind="cover" sizes="96px" eager />
      ))}
      <div className="lens" ref={lens} />
    </div>
  );
}
