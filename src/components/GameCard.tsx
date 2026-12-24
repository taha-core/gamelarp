import { Link } from "@tanstack/react-router";
import { memo, useState } from "react";
import { GameArt, PainBar } from "@/components/GameArt";
import { LibraryControl } from "@/components/LibraryControl";
import { CardFigure, Character } from "@/components/Poster";
import { getGenreLabel, type Game } from "@/data/catalog";
import { figureOf } from "@/data/figures";
import { cutoutOf } from "@/data/posters";
import { STATUS_INFO, type LibraryStatus } from "@/lib/library";
import { carryArt } from "@/motion/carry-art";

/**
 * A game on a shelf: its cover, which leans a little toward the pointer and slides up the
 * essentials on hover or focus, with the library menu in the corner. `wide` shows a screenshot instead.
 */
export const GameCard = memo(function GameCard({
  game,
  wide = false,
}: {
  game: Game;
  wide?: boolean;
}) {
  const [stamp, setStamp] = useState<LibraryStatus | null>(null);
  const cut = cutoutOf(game);
  const figure = cut ? undefined : figureOf(game);
  // Fetched when the card is first pointed at or tabbed to, not with the page.
  const [character, setCharacter] = useState<"waiting" | "wanted" | "lost">("waiting");
  const want = () => setCharacter((now) => ((cut || figure) && now === "waiting" ? "wanted" : now));
  return (
    <article
      className={wide ? "gcard wide" : "gcard"}
      data-tilt=""
      data-art-holder=""
      onPointerEnter={want}
      onFocus={want}
    >
      <div className="gcard-frame" data-art={game.slug}>
        <GameArt
          game={game}
          kind={wide ? "shot" : "cover"}
          // Less than the 46vw it takes up on a phone: twice the pixels is sharp enough there, and
          // the next larger file is four times the size.
          sizes={wide ? "(max-width: 640px) 92vw, 480px" : "(max-width: 640px) 30vw, 240px"}
        />
        {cut && character === "wanted" && (
          <Character game={game} cut={cut} sizes="320px" onLost={() => setCharacter("lost")} />
        )}
        {figure && character === "wanted" && (
          <CardFigure figure={figure} onLost={() => setCharacter("lost")} />
        )}
        <div className="gcard-over">
          <p>{game.tagline}</p>
          <p className="meta">{game.genres.map(getGenreLabel).join(", ")}</p>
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
