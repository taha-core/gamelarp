import { createFileRoute } from "@tanstack/react-router";
import { ReviewForm } from "@/components/ReviewForm";
import { getGameBySlug } from "@/data/catalog";

const TITLE = "Write a Review — GameLarp";
const DESCRIPTION =
  "Pick a game, rate it out of 5 stars, set the vibe, and publish your take to GameLarp.";

export const Route = createFileRoute("/review")({
  validateSearch: (search: Record<string, unknown>): { game: string | undefined } => {
    const raw = typeof search["game"] === "string" ? search["game"] : undefined;
    return { game: raw && getGameBySlug(raw) ? raw : undefined };
  },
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
  component: ReviewPage,
});

function ReviewPage() {
  const { game } = Route.useSearch();

  return (
    <>
      <section className="page-head">
        <div className="wrap">
          <span className="sticker">YOUR TURN</span>
          <h1 className="gl-h1">
            Drop a <span className="hl">review</span>
          </h1>
          <p className="lead">
            Pick a game, give it stars, set the vibe. Keep it honest and spoiler-tagged.
          </p>
        </div>
      </section>

      <section className="gl-section">
        <div className="wrap narrow">
          <ReviewForm {...(game ? { initialGameSlug: game } : {})} />
        </div>
      </section>
    </>
  );
}
