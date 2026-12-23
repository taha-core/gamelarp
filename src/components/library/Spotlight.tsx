import { Link } from "@tanstack/react-router";
import { Pencil } from "lucide-react";
import { FitTitle, GameArt } from "@/components/GameArt";
import { Hours } from "@/components/library/Hours";
import { openGameDialog } from "@/lib/game-dialog";
import type { LibraryItem } from "@/lib/library";
import { carryArt } from "@/motion/carry-art";

/** The game being played right now, across the page. */
export function Spotlight({ item }: { item: LibraryItem }) {
  const { entry, game } = item;
  return (
    <section className="spot" aria-label="Now playing" data-art-holder="">
      <div className="spot-art" data-art={game.slug} data-clip="">
        <GameArt game={game} kind="hero" sizes="100vw" eager />
      </div>
      <div className="wrap spot-copy">
        <h2>
          <span className="spot-now">Now playing</span>
          <Link
            to="/games/$slug"
            params={{ slug: game.slug }}
            onClick={(e) => carryArt(e.currentTarget, game.slug)}
          >
            <FitTitle>{game.title}</FitTitle>
          </Link>
        </h2>
        <Hours item={item} />
        <div className="spot-note">
          {entry.notes ? <p>{entry.notes}</p> : <p className="meta">No notes yet</p>}
          <button type="button" className="btn sm ghost" onClick={() => openGameDialog(game.slug)}>
            <Pencil aria-hidden="true" />
            Hours and notes
          </button>
        </div>
      </div>
    </section>
  );
}
