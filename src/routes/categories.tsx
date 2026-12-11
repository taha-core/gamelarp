import { createFileRoute } from "@tanstack/react-router";
import { GenreTile } from "@/components/GameCard";
import { GAMES, GENRES } from "@/data/catalog";

const TITLE = "Categories — GameLarp";
const DESCRIPTION =
  "Pick from 8 curated gaming genres across 60 legendary and hidden-gem titles on GameLarp.";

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

function CategoriesPage() {
  return (
    <>
      <section className="page-head">
        <div className="wrap">
          <h1 className="gl-h1">
            Pick a <span className="hl">category</span>
          </h1>
          <p className="lead">Eight genres, {GAMES.length} games. Tap one.</p>
        </div>
      </section>

      <section className="gl-section">
        <div className="wrap">
          <div className="tiles big">
            {GENRES.map((genre, i) => (
              <GenreTile key={genre.slug} genre={genre} index={i} />
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
