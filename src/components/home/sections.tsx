import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useRef, useState, type CSSProperties } from "react";
import { GameArt, PainBar } from "@/components/GameArt";
import { GameCard } from "@/components/GameCard";
import {
  CATALOG,
  GAMES,
  GENRES,
  TOTAL_SCREENSHOTS,
  getFloor,
  getGenreFace,
  hardestGames,
  resolveGames,
  withoutEmoji,
} from "@/data/catalog";
import { carryArt } from "@/motion/carry-art";
import { DESKTOP, ScrollTrigger, SplitText, gsap, setFloor, useMotion } from "@/motion/core";

const FRESH = resolveGames(CATALOG.freshDrops);
const TRENDING = resolveGames(CATALOG.trending);
const HARDEST = hardestGames(10);

/** The pitch, lit up word by word as it is read, with game art set into the sentences. */
export function Pitch() {
  const ref = useRef<HTMLElement>(null);
  useMotion(ref, () => {
    const text = ref.current!.querySelector(".pitch-text");
    const split = SplitText.create(text, { type: "words" });
    gsap.fromTo(
      split.words,
      { opacity: 0.16 },
      {
        opacity: 1,
        stagger: 0.1,
        duration: 0.4,
        ease: "none",
        scrollTrigger: { trigger: text, start: "top 78%", end: "bottom 45%", scrub: 0.4 },
      },
    );
    gsap.from(".pitch-art", {
      scaleX: 0,
      stagger: 0.25,
      scrollTrigger: { trigger: text, start: "top 70%", once: true },
    });
  });
  const art = resolveGames(["ghost-of-tsushima", "cuphead", "cyberpunk"]);
  const inline = (i: number) =>
    art[i] && (
      <span className="pitch-art" aria-hidden="true">
        <GameArt game={art[i]} kind="hero" sizes="240px" />
      </span>
    );
  return (
    <section className="pitch wrap" ref={ref}>
      <p className="pitch-text">
        Legendary adventures, {inline(0)} hidden indie gems {inline(1)} and unforgettable worlds.
        Browse real screenshots, check the pain level {inline(2)} before you commit, and drop your
        own review.
      </p>
      <dl className="tally">
        <div>
          <dd data-count={GAMES.length}>{GAMES.length}</dd>
          <dt>games</dt>
        </div>
        <div>
          <dd data-count={GENRES.length}>{GENRES.length}</dd>
          <dt>genres</dt>
        </div>
        <div>
          <dd data-count={TOTAL_SCREENSHOTS}>{TOTAL_SCREENSHOTS}</dd>
          <dt>screenshots</dt>
        </div>
      </dl>
    </section>
  );
}

/** Fresh drops: a gallery wall that travels sideways as you scroll; a plain swipe row on touch. */
export function FreshDrops() {
  const ref = useRef<HTMLDivElement>(null);
  useMotion(ref, () => {
    gsap.matchMedia().add(DESKTOP, () => {
      const root = ref.current!;
      const section = root.querySelector<HTMLElement>(".drops")!;
      const track = root.querySelector<HTMLElement>(".drops-track")!;
      const distance = () => track.scrollWidth - section.clientWidth;
      section.classList.add("pinned");
      const travel = gsap.to(track, {
        x: () => -distance(),
        ease: "none",
        scrollTrigger: {
          trigger: section,
          start: "top top",
          end: () => `+=${distance()}`,
          pin: true,
          scrub: true,
          invalidateOnRefresh: true,
        },
      });
      for (const drop of gsap.utils.toArray<HTMLElement>(".drop")) {
        gsap.fromTo(
          drop.querySelector("img"),
          { xPercent: -7 },
          {
            xPercent: 7,
            ease: "none",
            scrollTrigger: {
              trigger: drop,
              containerAnimation: travel,
              start: "left right",
              end: "right left",
              scrub: true,
            },
          },
        );
      }
      // Tabbing to a game that is off screen scrolls the page to where it comes into view.
      const onFocus = (e: FocusEvent) => {
        const drop = (e.target as Element).closest<HTMLElement>(".drop");
        const trigger = travel.scrollTrigger;
        if (!drop || !trigger || !drop.matches(":focus-visible")) return;
        const progress = Math.min(1, Math.max(0, (drop.offsetLeft - 160) / distance()));
        window.scrollTo({ top: trigger.start + progress * (trigger.end - trigger.start) });
      };
      track.addEventListener("focusin", onFocus);
      return () => {
        section.classList.remove("pinned");
        track.removeEventListener("focusin", onFocus);
      };
    });
  });
  return (
    <div ref={ref}>
      <section className="drops" aria-labelledby="drops-title">
        <div className="drops-track">
          <header className="drops-head">
            <h2 id="drops-title" className="display">
              Fresh
              <br />
              drops
            </h2>
            <p>The newest arrivals, from {Math.min(...FRESH.map((g) => g.year))} to now</p>
          </header>
          {FRESH.map((game) => (
            <Link
              key={game.slug}
              className="drop"
              to="/games/$slug"
              params={{ slug: game.slug }}
              onClick={(e) => carryArt(e.currentTarget, game.slug)}
            >
              <span className="drop-art" data-art={game.slug}>
                <GameArt game={game} kind="shot" sizes="(max-width: 1023px) 82vw, 760px" />
              </span>
              <span className="drop-year" aria-hidden="true">
                {game.year}
              </span>
              <strong>{game.title}</strong>
              <span className="drop-tag">{game.tagline}</span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

/** Top 10 by pain level. The cover on the side and the page colour follow the row being read. */
export function PainChart() {
  const ref = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  useMotion(ref, () => {
    gsap.utils.toArray<HTMLElement>(".rank").forEach((row, i) => {
      gsap.from(row.querySelectorAll(".rank-n, .rank-title"), {
        xPercent: (n: number) => (n ? 12 : -40),
        autoAlpha: 0,
        scrollTrigger: { trigger: row, start: "top 92%", once: true },
      });
      ScrollTrigger.create({
        trigger: row,
        start: "top 55%",
        end: "bottom 55%",
        onToggle: (self) => {
          if (!self.isActive) return;
          setActive(i);
          const game = HARDEST[i];
          if (game) setFloor(getFloor(game.slug));
        },
      });
    });
    ScrollTrigger.create({
      trigger: ref.current,
      start: "top 55%",
      end: "bottom 55%",
      onLeave: () => setFloor(null),
      onLeaveBack: () => setFloor(null),
    });
  });
  return (
    <section className="chart wrap" ref={ref} aria-labelledby="chart-title">
      <div className="chart-side" aria-hidden="true">
        <div className="chart-art">
          {HARDEST.map((game, i) => (
            <div key={game.slug} className={i <= active ? "on" : undefined}>
              {/* The next cover is fetched while this one is being read. */}
              {i <= active + 1 && <GameArt game={game} kind="cover" sizes="480px" />}
            </div>
          ))}
        </div>
      </div>
      <div className="chart-main">
        <h2 id="chart-title" className="display" data-split="">
          Top 10 that hurt
        </h2>
        <p className="lead">Ranked by pain level, then by how many hours it lasts</p>
        <ol>
          {HARDEST.map((game, i) => (
            <li key={game.slug} className={i === active ? "rank on" : "rank"}>
              <Link
                to="/games/$slug"
                params={{ slug: game.slug }}
                onPointerEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
              >
                <span className="rank-n">{i + 1}</span>
                <span className="rank-cover" aria-hidden="true">
                  <GameArt game={game} kind="cover" sizes="64px" />
                </span>
                <span className="rank-title">{game.title}</span>
                <span className="rank-end">
                  <PainBar pain={game.pain} />
                  <span className="meta">{game.timeSink}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/** Trending: five columns of covers that drift past each other. */
export function Trending() {
  const ref = useRef<HTMLElement>(null);
  useMotion(ref, () => {
    gsap.matchMedia().add("(min-width: 1024px)", () => {
      gsap.utils.toArray<HTMLElement>(".drift-col").forEach((column, i) => {
        gsap.fromTo(
          column,
          { y: i % 2 ? 120 : 0 },
          {
            y: i % 2 ? -40 : 80,
            ease: "none",
            scrollTrigger: {
              trigger: ".drift",
              start: "top bottom",
              end: "bottom top",
              scrub: 0.6,
            },
          },
        );
      });
    });
  });
  const columns = [0, 1, 2, 3, 4].map((c) => TRENDING.filter((_, i) => i % 5 === c));
  return (
    <section className="trending wrap" ref={ref} aria-labelledby="trending-title">
      <header className="split-head">
        <h2 id="trending-title" className="display" data-split="">
          Trending now
        </h2>
        <Link
          className="btn ghost"
          data-magnetic=""
          to="/library"
          search={{ genre: "all", pain: "all", sort: "featured" }}
        >
          See all {GAMES.length} games
          <ArrowRight aria-hidden="true" />
        </Link>
      </header>
      <div className="drift">
        {columns.map((games, c) => (
          <div className="drift-col" key={c}>
            {games.map((game) => (
              <GameCard key={game.slug} game={game} />
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

/** Eight slats side by side; the one under the pointer or focus opens up. */
export function Lanes() {
  return (
    <section className="lanes" aria-labelledby="lanes-title">
      <h2 id="lanes-title" className="display wrap" data-split="">
        Pick your lane
      </h2>
      <div className="slats" data-rise="">
        {GENRES.map((genre) => {
          const face = getGenreFace(genre.slug);
          return (
            <Link
              key={genre.slug}
              className="slat"
              to="/genres/$genre"
              params={{ genre: genre.slug }}
              aria-label={`${genre.name}, ${genre.count} games`}
            >
              {face && <GameArt game={face} kind="hero" sizes="70vw" />}
              <span className="slat-copy">
                <strong>{genre.name}</strong>
                <span>{genre.lead}</span>
              </span>
              <b>{genre.count}</b>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

/** Quick picks: choose a mood and get dealt six covers. */
export function QuickPicks() {
  const ref = useRef<HTMLElement>(null);
  const [pick, setPick] = useState(0);
  const [held, setHeld] = useState<string | null>(null);
  const group = CATALOG.quickPicks[pick]!;
  const games = resolveGames(group.games);
  const shown = games.find((g) => g.slug === held);

  useMotion(ref, () => {
    gsap.from(".hand > *", {
      x: (i: number, el: HTMLElement) =>
        (el.parentElement?.clientWidth ?? 0) / 2 - el.offsetLeft - el.offsetWidth / 2,
      y: 260,
      rotation: 0,
      autoAlpha: 0,
      stagger: 0.06,
      duration: 1.1,
      scrollTrigger: { trigger: ".hand", start: "top 88%", once: true },
    });
  }, [pick]);

  return (
    <section className="picks wrap" ref={ref} aria-labelledby="picks-title">
      <h2 id="picks-title" className="sr-only">
        Quick picks
      </h2>
      <div className="moods" role="group" aria-label="Pick a mood">
        {CATALOG.quickPicks.map((g, i) => (
          <button
            key={g.title}
            type="button"
            className="mood display"
            aria-pressed={i === pick}
            onClick={() => {
              setPick(i);
              setHeld(null);
            }}
          >
            {withoutEmoji(g.title)}
          </button>
        ))}
      </div>
      <div className="hand" key={pick} onPointerLeave={() => setHeld(null)}>
        {games.map((game, i) => (
          <Link
            key={game.slug}
            className="held"
            to="/games/$slug"
            params={{ slug: game.slug }}
            aria-label={`${game.title}, ${game.timeSink}`}
            style={{ "--k": i - (games.length - 1) / 2 } as CSSProperties}
            onPointerEnter={() => setHeld(game.slug)}
            onFocus={() => setHeld(game.slug)}
            onClick={(e) => carryArt(e.currentTarget, game.slug)}
          >
            <span data-art={game.slug}>
              <GameArt game={game} kind="cover" sizes="(max-width: 640px) 34vw, 260px" />
            </span>
          </Link>
        ))}
      </div>
      <p className="hand-label" aria-hidden="true">
        {shown ? (
          <>
            <b>{shown.title}</b> {shown.timeSink}
          </>
        ) : (
          group.subtitle
        )}
      </p>
    </section>
  );
}

/** Twenty titles in a strip that only moves while the page does. */
export function TitleStrip() {
  const ref = useRef<HTMLDivElement>(null);
  useMotion(ref, () => {
    gsap.fromTo(
      ".strip-line",
      { xPercent: 0 },
      {
        xPercent: -46,
        ease: "none",
        scrollTrigger: { trigger: ref.current, start: "top bottom", end: "bottom top", scrub: 0.5 },
      },
    );
  });
  return (
    <div className="strip" ref={ref} aria-hidden="true">
      <div className="strip-line">
        {CATALOG.ticker.map((title) => (
          <span key={title}>{title}</span>
        ))}
      </div>
    </div>
  );
}

export function Spill() {
  return (
    <section className="spill" data-clip="">
      <div className="wrap">
        <h2 className="display">
          Played something?
          <br />
          Spill
        </h2>
        <div>
          <p>Rate it, pick a vibe and tell everyone if it is peak or mid</p>
          <Link className="btn dark" data-magnetic="" to="/review" search={{ game: undefined }}>
            Write a review
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
