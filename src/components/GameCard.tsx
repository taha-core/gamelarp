import { Link } from "@tanstack/react-router";
import type { CSSProperties } from "react";
import { getGenreLabel, type Game, type GenreInfo } from "@/data/catalog";
import { useLibraryEntry } from "@/hooks/use-account";
import { STATUS_INFO } from "@/lib/library";

export function PainPips({ pain }: { pain: number }) {
  return (
    <span
      className="pips"
      title={`Pain level ${pain}/5`}
      aria-label={`Pain level ${pain} out of 5`}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <i key={n} className={n <= pain ? "on" : undefined} />
      ))}
    </span>
  );
}

export function PosterArt({
  game,
  variant = "card",
}: {
  game: Game;
  variant?: "card" | "cover" | "wide";
}) {
  const hueStyle = { "--h": game.hue ?? 240 } as CSSProperties;
  if (variant === "wide") {
    return <div className="art wide" style={hueStyle} aria-hidden="true" />;
  }
  return (
    <div className={variant === "cover" ? "art cover" : "art"} style={hueStyle} aria-hidden="true">
      <em>{game.artEmoji ?? "🎮"}</em>
      <b>{game.title}</b>
    </div>
  );
}

export function GameCard({ game, index = 0 }: { game: Game; index?: number }) {
  const cardStyle = { "--i": index % 12 } as CSSProperties;
  const genreText = game.genres.map(getGenreLabel).join(", ");
  const status = useLibraryEntry(game.slug)?.status;
  const info = status ? STATUS_INFO[status] : null;

  return (
    <Link className="card" to="/games/$slug" params={{ slug: game.slug }} style={cardStyle}>
      <div className="media">
        {game.coverUrl ? (
          <img
            src={game.coverUrl}
            alt={`${game.title} cover art`}
            width={600}
            height={900}
            loading="lazy"
            decoding="async"
          />
        ) : (
          <PosterArt game={game} />
        )}
        <span className="tag">{game.tagline}</span>
        {info && (
          <span className={`gl-badge ${info.className}`}>
            {info.emoji} {info.label}
            <span className="sr-only"> (in your library)</span>
          </span>
        )}
      </div>
      <div className="info">
        <h3>{game.title}</h3>
        <div className="meta">
          {game.year} · {genreText}
        </div>
        <PainPips pain={game.pain} />
      </div>
    </Link>
  );
}

export function GenreTile({ genre, index = 0 }: { genre: GenreInfo; index?: number }) {
  const tileStyle = { "--i": index } as CSSProperties;
  return (
    <Link
      className={`tile t-${genre.slug}`}
      to="/genres/$genre"
      params={{ genre: genre.slug }}
      style={tileStyle}
    >
      <em>{genre.emoji}</em>
      <b>{genre.name}</b>
      <span>
        {genre.count} {genre.count === 1 ? "game" : "games"}
      </span>
    </Link>
  );
}
