import { Link } from "@tanstack/react-router";
import { memo, useState } from "react";
import { GameArt, PainBar } from "@/components/GameArt";
import { LibraryControl } from "@/components/LibraryControl";
import { getGenreLabel, type Game } from "@/data/catalog";
import { STATUS_INFO, type LibraryStatus } from "@/lib/library";
import { carryArt } from "@/motion/carry-art";

/**
 * A game on a shelf: its cover, which leans toward the pointer and slides up the essentials on
 * hover or focus, with the library menu in the corner. `wide` shows a screenshot instead.
 */
export const GameCard = memo(function GameCard({
  game,
  wide = false,
}: {
  game: Game;
  wide?: boolean;
}) {
  const [stamp, setStamp] = useState<LibraryStatus | null>(null);
  return (
    <article className={wide ? "gcard wide" : "gcard"} data-tilt="" data-art-holder="">
      <div className="gcard-frame" data-art={game.slug}>
        <GameArt
          game={game}
          kind={wide ? "shot" : "cover"}
          sizes={wide ? "(max-width: 640px) 92vw, 480px" : "(max-width: 640px) 46vw, 240px"}
        />
        <span className="gcard-light" aria-hidden="true" />
        <div className="gcard-over">
          <p>{game.tagline}</p>
          <ul>
            {game.genres.map((genre) => (
              <li key={genre}>{getGenreLabel(genre)}</li>
            ))}
          </ul>
        </div>
        {stamp && (
          <span className="stamp" aria-hidden="true" onAnimationEnd={() => setStamp(null)}>
            {STATUS_INFO[stamp].label}
          </span>
        )}
      </div>
      <div className="gcard-copy">
        <h3>
          <Link
            className="gcard-link"
            to="/games/$slug"
            params={{ slug: game.slug }}
            onClick={(e) => carryArt(e.currentTarget, game.slug)}
          >
            {game.title}
          </Link>
        </h3>
        <p className="meta">
          <span>{game.year}</span>
          <span>{game.timeSink}</span>
        </p>
        <PainBar pain={game.pain} />
      </div>
      <LibraryControl gameSlug={game.slug} title={game.title} compact onSaved={setStamp} />
    </article>
  );
});
