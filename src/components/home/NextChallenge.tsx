import { Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { startTransition, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { GameCard } from "@/components/GameCard";
import type { Game } from "@/data/catalog";
import { BY_LEVEL, LEVELS, toneOf } from "@/data/pain-levels";
import { useLibrary, useSession, useShelf } from "@/hooks/use-account";
import { useNear } from "@/hooks/use-near";
import { usePicks } from "@/hooks/use-picks";
import { NO_FILTERS } from "@/lib/library-search";
import { gsap } from "@/motion/core";
import { motionOn } from "@/motion/prefs";

const CARDS = 12;
/** Seconds a level has to stay before its cards come: not for the ones somebody only passes. */
const REST = 0.15;

/**
 * Games of one level that this player could play next: the same suggestions as on the page "What
 * should I play next", which go by the library, the ratings in it and what was hidden there. The
 * code for that is fetched once somebody comes `near`.
 */
function useSuggestions(level: number, near: boolean): Game[] | null {
  const [picks, setPicks] = useState<typeof import("@/lib/picks")>();
  useEffect(() => {
    if (!near) return;
    let gone = false;
    void import("@/lib/picks").then((module) => {
      if (!gone) setPicks(module);
    });
    return () => {
      gone = true;
    };
  }, [near]);
  const { user } = useSession();
  const library = useLibrary();
  const { marks } = useShelf();
  const { picks: said, ready } = usePicks();
  const known = ready && (user === null || !library.isPending);
  return useMemo(() => {
    if (!picks || !known) return null;
    const player = { ...said, entries: library.data ?? [], marks };
    return picks
      .suggest({ genres: said.answers?.genres, level }, player, CARDS)
      .map(({ game }) => game);
    // Once for each level: a game that was just added to the library stays where it is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picks, known, level]);
}

/** A row of cards under the panels. The old ones leave before the new ones come. */
export function NextChallenge({ level }: { level: number }) {
  const row = useRef<HTMLUListElement>(null);
  const [shown, setShown] = useState(level);
  const games = useSuggestions(shown, useNear(row, "60%"));
  const { name } = LEVELS[level - 1]!;
  const count = BY_LEVEL[level - 1]!.length;

  useEffect(() => {
    if (level === shown) return;
    if (!motionOn || !row.current!.children.length) {
      const timer = window.setTimeout(() => setShown(level), REST * 1000);
      return () => window.clearTimeout(timer);
    }
    // Another level meanwhile starts this again from wherever the cards are by then.
    const leave = gsap.to(row.current!.children, {
      x: -28,
      opacity: 0,
      delay: REST,
      duration: 0.2,
      ease: "power2.in",
      stagger: { amount: 0.08 },
      overwrite: true,
      // Twelve cards at once would hold up a panel that is still opening.
      onComplete: () => startTransition(() => setShown(level)),
    });
    return () => {
      leave.kill();
    };
  }, [level, shown]);

  const came = useRef<Game[] | null>(null);
  useLayoutEffect(() => {
    const before = came.current;
    came.current = games;
    if (!before || before === games) return;
    row.current!.scrollTo({ left: 0, behavior: "instant" });
    if (!motionOn || !games?.length) return;
    const enter = gsap.fromTo(
      row.current!.children,
      { x: 36, opacity: 0 },
      {
        x: 0,
        opacity: 1,
        duration: 0.45,
        ease: "power3.out",
        stagger: 0.045,
        overwrite: true,
        clearProps: "transform,opacity",
      },
    );
    return () => {
      enter.kill();
    };
  }, [games]);

  const scroll = (way: 1 | -1) =>
    row.current!.scrollBy({
      left: way * row.current!.clientWidth * 0.8,
      behavior: motionOn ? "smooth" : "instant",
    });

  return (
    <div className="hurt-next">
      <header className="wrap" style={toneOf(level)}>
        <div>
          <h3>Your next challenge</h3>
          <p role="status">
            <b>{count}</b> {name.toLowerCase()} {count === 1 ? "game" : "games"}
          </p>
        </div>
        <div className="btns">
          <button type="button" className="icon-btn" aria-label="Back" onClick={() => scroll(-1)}>
            <ArrowLeft aria-hidden="true" />
          </button>
          <button type="button" className="icon-btn" aria-label="More" onClick={() => scroll(1)}>
            <ArrowRight aria-hidden="true" />
          </button>
          <Link className="btn ghost" to="/library" search={{ ...NO_FILTERS, level }}>
            View all {count} games
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </header>
      <ul
        ref={row}
        className="hurt-cards"
        style={toneOf(shown)}
        aria-busy={level !== shown || !games}
      >
        {games?.map((game) => (
          <li key={game.slug}>
            <GameCard game={game} />
          </li>
        ))}
      </ul>
    </div>
  );
}
