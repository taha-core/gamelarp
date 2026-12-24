import { useLayoutEffect, useReducer, useRef, type RefObject } from "react";
import { GameCard } from "@/components/GameCard";
import type { Game } from "@/data/catalog";

const PAGE = 60;

/** How far each list was opened, so coming back from a game finds the same cards in place. */
const opened = new Map<string, number>();

interface GameGridProps {
  games: readonly Game[];
  list: RefObject<HTMLUListElement | null>;
  isWide?: (index: number) => boolean;
  /** Set by pages that keep the number of open cards in their address. */
  shown?: number | undefined;
  onShow?: (count: number) => void;
}

/** Game cards, 60 at a time, so the end of the page stays within reach. */
export function GameGrid({ games, list, isWide, shown, onShow }: GameGridProps) {
  const order = games.map((g) => g.slug).join();
  const count = Math.max(shown ?? 0, opened.get(order) ?? PAGE);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const firstNew = useRef<number | null>(null);

  // The button moves down past the new cards, so the keyboard goes to the first of them instead.
  useLayoutEffect(() => {
    if (firstNew.current === null) return;
    const card = list.current?.children[firstNew.current];
    card?.querySelector("a")?.focus({ preventScroll: true });
    firstNew.current = null;
  }, [count, list]);

  return (
    <>
      <h2 className="sr-only">Games</h2>
      <ul className="grid" ref={list} data-cards="">
        {games.slice(0, count).map((game, i) => {
          const wide = isWide?.(i) ?? false;
          return (
            <li key={game.slug} className={wide ? "wide" : undefined}>
              <GameCard game={game} wide={wide} />
            </li>
          );
        })}
      </ul>
      {count < games.length && (
        <div className="more">
          <button
            type="button"
            className="btn"
            onClick={() => {
              firstNew.current = count;
              opened.set(order, count + PAGE);
              onShow?.(count + PAGE);
              redraw();
            }}
          >
            Show {Math.min(PAGE, games.length - count)} more
          </button>
          <p className="meta">
            {count} of {games.length} shown
          </p>
        </div>
      )}
    </>
  );
}
