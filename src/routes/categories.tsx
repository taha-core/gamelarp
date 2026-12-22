import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { GameArt } from "@/components/GameArt";
import { Page } from "@/components/Page";
import { GAMES, GENRES, getGamesByGenre, getGenreFace } from "@/data/catalog";

const TITLE = "Categories — GameLarp";
const DESCRIPTION = `${GAMES.length} games in 8 genres, each with a pain level, real screenshots and player reviews.`;

export const Route = createFileRoute("/categories")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CategoriesPage,
});

/** Eight full-width rows; a row opens onto its art under the pointer or keyboard focus. */
function CategoriesPage() {
  return (
    <Page className="categories">
      <header className="wrap categories-head">
        <h1 className="display" data-split="">
          Pick a category
        </h1>
        <p className="lead">Eight genres, {GAMES.length} games</p>
      </header>
      <ul className="genre-rows" data-rise="">
        {GENRES.map((genre) => {
          const face = getGenreFace(genre.slug);
          // Only games that are this genre first, so no two rows show the same covers.
          const covers = getGamesByGenre(genre.slug)
            .filter((g) => g !== face && g.genres[0] === genre.slug)
            .slice(0, 3);
          return (
            <li key={genre.slug}>
              <Link to="/genres/$genre" params={{ genre: genre.slug }}>
                <span className="genre-row-art" aria-hidden="true">
                  {face && <GameArt game={face} kind="hero" sizes="100vw" />}
                </span>
                <strong>{genre.name}</strong>
                <span className="genre-row-lead">{genre.lead}</span>
                <span className="genre-row-covers" aria-hidden="true">
                  {covers.map((game) => (
                    <GameArt key={game.slug} game={game} kind="cover" sizes="120px" />
                  ))}
                </span>
                <span className="genre-row-count">
                  {genre.count} {genre.count === 1 ? "game" : "games"}
                  <ArrowUpRight aria-hidden="true" />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Page>
  );
}
