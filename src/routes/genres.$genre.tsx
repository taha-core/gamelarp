import { createFileRoute, notFound } from "@tanstack/react-router";
import { GameCard } from "@/components/GameCard";
import { getGamesByGenre, getGenreBySlug } from "@/data/catalog";

export const Route = createFileRoute("/genres/$genre")({
  // A fresh page for each genre (see games.$slug.tsx).
  remountDeps: ({ params }) => params,
  beforeLoad: ({ params }) => {
    const genre = getGenreBySlug(params.genre);
    if (!genre) throw notFound();
  },
  head: ({ params }) => {
    const genre = getGenreBySlug(params.genre);
    const title = genre ? `${genre.name} Games — GameLarp` : "Genre — GameLarp";
    const description = genre
      ? `${genre.lead} Browse all ${genre.count} ${genre.name} games on GameLarp.`
      : "Browse curated games by genre on GameLarp.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
    };
  },
  component: GenrePage,
});

function GenrePage() {
  const { genre: genreSlug } = Route.useParams();
  const genre = getGenreBySlug(genreSlug);
  if (!genre) return null;

  const games = getGamesByGenre(genre.slug);

  return (
    <>
      <section className={`page-head t-${genre.slug}`}>
        <div className="wrap">
          <span className="sticker">{games.length} GAMES</span>
          <h1 className="gl-h1">
            {genre.emoji} <span className="hl">{genre.name}</span>
          </h1>
          <p className="lead">{genre.lead}</p>
        </div>
      </section>

      <section className="gl-section">
        <div className="wrap">
          <div className="grid">
            {games.map((game, i) => (
              <GameCard key={game.slug} game={game} index={i} />
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
