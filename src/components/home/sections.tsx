import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useRef, useState, type CSSProperties } from "react";
import { GameArt, PainBar } from "@/components/GameArt";
import { GameCard } from "@/components/GameCard";
import {
  CATALOG,
  GAMES,
  GENRES,
  getGenreFace,
  hardestGames,
  resolveGames,
  timeSinkHours,
  withoutEmoji,
  type Game,
} from "@/data/catalog";
import { CAST, figureOf, figureUrl, type Figure } from "@/data/figures";
import { useFeature } from "@/hooks/use-features";
import { carryArt } from "@/motion/carry-art";
import { setGame } from "@/motion/backdrop";
import { DESKTOP, ScrollTrigger, gsap, useMotion } from "@/motion/core";

const FIGURES = resolveGames(CAST).flatMap((game) => {
  const figure = figureOf(game);
  return figure ? [{ game, figure }] : [];
});
/** Wide ones are lower, so that nobody takes the place of three. */
const castHeight = ({ width, height }: Figure) => Math.min(1, Math.sqrt((0.9 * height) / width));
const FRESH = resolveGames(CATALOG.freshDrops);
const STARTERS = resolveGames(CATALOG.trending);
const HARDEST = hardestGames(10);
const LONGEST = Math.max(...HARDEST.map(timeSinkHours));

/** The pain bar's own colours for a whole mood: blue for easy hands, violet for hard ones. */
function moodColor(games: Game[]): string {
  const pain = games.reduce((sum, game) => sum + game.pain, 0) / games.length;
  return pain < 2.5 ? "var(--cool)" : pain < 4 ? "var(--mid)" : "var(--hit)";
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
          // The games go by faster than the page scrolls, so eight of them don't hold it for long.
          end: () => `+=${distance() * 0.6}`,
          pin: true,
          scrub: true,
          invalidateOnRefresh: true,
        },
      });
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
    <div ref={ref} className="drops-hold">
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
  const show = (i: number) => {
    setActive(i);
    setGame(HARDEST[i]!.slug);
  };
  useMotion(ref, () => {
    gsap.utils.toArray<HTMLElement>(".rank").forEach((row, i) => {
      gsap.from(row.firstElementChild, {
        y: 16,
        opacity: 0,
        scrollTrigger: { trigger: row, start: "top 92%", once: true },
      });
      ScrollTrigger.create({
        trigger: row,
        start: "top 55%",
        end: "bottom 55%",
        onToggle: (self) => {
          if (self.isActive) show(i);
        },
      });
    });
    ScrollTrigger.create({
      trigger: ref.current,
      start: "top 55%",
      end: "bottom 55%",
      onLeave: () => setGame(null),
      onLeaveBack: () => setGame(null),
    });
  });
  return (
    <section className="chart wrap" ref={ref} aria-labelledby="chart-title">
      <div className="chart-side" aria-hidden="true">
        <div className="chart-art">
          {HARDEST.map((game, i) => (
            <div
              key={game.slug}
              className={i <= active ? "on" : undefined}
              data-art={i === active ? game.slug : undefined}
            >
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
        <p className="lead">
          Ranked by pain level, then by hours. The longer the bar, the longer the fight
        </p>
        <ol>
          {HARDEST.map((game, i) => (
            <li key={game.slug} className={i === active ? "rank on" : "rank"}>
              <Link
                to="/games/$slug"
                params={{ slug: game.slug }}
                onPointerEnter={() => show(i)}
                onFocus={() => show(i)}
                onClick={(e) => {
                  // The large cover grows into the page; phones only have the small one in the row.
                  const side = ref.current!.querySelector(".chart-side")!;
                  carryArt(side.clientWidth ? side : e.currentTarget, game.slug);
                }}
              >
                <span className="rank-n">{i + 1}</span>
                <span className="rank-cover" data-art={game.slug} aria-hidden="true">
                  <GameArt game={game} kind="cover" sizes="64px" />
                </span>
                <span className="rank-title">{game.title}</span>
                <span className="rank-end">
                  <span style={{ width: `${(timeSinkHours(game) / LONGEST) * 100}%` }}>
                    <PainBar pain={game.pain} />
                  </span>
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

/** Ten games to begin with. Two wide cards fill the grid to whole rows at 6, 4 and 2 columns. */
export function StartHere() {
  return (
    <section className="wrap" aria-labelledby="start-title">
      <header className="split-head">
        <h2 id="start-title" className="display" data-split="">
          Start here
        </h2>
        <Link
          className="btn ghost"
          to="/library"
          search={{ genre: "all", pain: "all", sort: "featured" }}
        >
          See all {GAMES.length} games
          <ArrowRight aria-hidden="true" />
        </Link>
      </header>
      <ul className="grid six" data-cards="">
        {STARTERS.map((game, i) => {
          const wide = i === 0 || i === 7;
          return (
            <li key={game.slug} className={wide ? "wide" : undefined}>
              <GameCard game={game} wide={wide} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Figures from the games' own art in a row, which walks past while the page scrolls. */
export function Cast() {
  const ref = useRef<HTMLElement>(null);
  useMotion(ref, () => {
    const section = ref.current!;
    const row = section.querySelector<HTMLElement>(".cast-row")!;
    gsap.from(row.children, {
      yPercent: 30,
      opacity: 0,
      stagger: 0.06,
      scrollTrigger: { trigger: row, start: "top 85%", once: true },
    });
    gsap.matchMedia().add(DESKTOP, () => {
      section.classList.add("walking");
      const distance = () => Math.max(0, row.scrollWidth - section.clientWidth);
      const walk = gsap.to(row, {
        x: () => -distance(),
        ease: "none",
        scrollTrigger: {
          trigger: row,
          start: "top 80%",
          end: "bottom 25%",
          scrub: 0.6,
          invalidateOnRefresh: true,
        },
      });
      // Tabbing to somebody who is off screen brings them in.
      const onFocus = (e: FocusEvent) => {
        const { left, right } = (e.target as Element).getBoundingClientRect();
        const trigger = walk.scrollTrigger;
        if (!trigger || !distance() || (left >= 0 && right <= section.clientWidth)) return;
        const by = (left + right - section.clientWidth) / 2 / distance();
        window.scrollBy({ top: by * (trigger.end - trigger.start) });
      };
      row.addEventListener("focusin", onFocus);
      return () => {
        section.classList.remove("walking");
        row.removeEventListener("focusin", onFocus);
      };
    });
  });
  if (FIGURES.length === 0) return null;
  return (
    <section className="cast" aria-labelledby="cast-title" ref={ref}>
      <header className="wrap">
        <h2 id="cast-title" className="display" data-split="">
          The usual suspects
        </h2>
        <p className="lead">Everyone here has a game to blame</p>
      </header>
      <ul className="cast-row">
        {FIGURES.map(({ game, figure }) => (
          <li key={game.slug}>
            <Link
              to="/games/$slug"
              params={{ slug: game.slug }}
              style={{ "--tall": castHeight(figure) } as CSSProperties}
            >
              <img
                src={figureUrl(figure, "figure")}
                alt=""
                width={figure.width}
                height={figure.height}
                loading="lazy"
                decoding="async"
                draggable={false}
              />
              <span>{game.title}</span>
            </Link>
          </li>
        ))}
      </ul>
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
  const more = useFeature("picks");
  const [pick, setPick] = useState(0);
  const [held, setHeld] = useState<string | null>(null);
  /** Moods whose backdrop has been fetched: the first, then each one that is picked. */
  const [dealt, setDealt] = useState([0]);
  const group = CATALOG.quickPicks[pick]!;
  const games = resolveGames(group.games);
  const shown = games.find((g) => g.slug === held);

  useMotion(ref, () => {
    // Empty when every game of a mood has been archived.
    const cards = gsap.utils.toArray<HTMLElement>(".hand > *");
    if (cards.length === 0) return;
    gsap.from(cards, {
      x: (_: number, el: HTMLElement) =>
        (el.parentElement?.clientWidth ?? 0) / 2 - el.offsetLeft - el.offsetWidth / 2,
      y: 260,
      rotation: 0,
      opacity: 0,
      stagger: 0.06,
      duration: 1.1,
      scrollTrigger: { trigger: ".hand", start: "top 88%", once: true },
    });
  }, [pick]);

  return (
    <section
      id="picks"
      className="picks wrap"
      ref={ref}
      tabIndex={-1}
      aria-labelledby="picks-title"
      style={{ "--mood": moodColor(games) } as CSSProperties}
    >
      {/* The mood's first game, faint, behind the hand it leads. */}
      <div className="picks-back" aria-hidden="true">
        {CATALOG.quickPicks.map((g, i) => {
          const lead = resolveGames(g.games)[0];
          return (
            lead &&
            dealt.includes(i) && (
              <div key={g.title} className={i === pick ? "on" : undefined}>
                <GameArt game={lead} kind="hero" sizes="100vw" />
              </div>
            )
          );
        })}
      </div>
      <h2 id="picks-title" className="lead">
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
              setDealt((moods) => (moods.includes(i) ? moods : [...moods, i]));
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
      {more && (
        <Link className="btn ghost picks-more" to="/next">
          What should I play next
          <ArrowRight aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}

export function Spill() {
  return (
    <section className="spill wrap">
      <div>
        <h2 className="display" data-split="">
          Played something? Spill
        </h2>
        <div>
          <p className="lead">Rate it, pick a vibe and tell everyone if it is peak or mid</p>
          <Link className="btn" to="/review" search={{ game: undefined }}>
            Write a review
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
