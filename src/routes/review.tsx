import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { FitTitle, GameArt, PainBar } from "@/components/GameArt";
import { Page } from "@/components/Page";
import { ReviewForm } from "@/components/ReviewForm";
import { getFloor, getGameBySlug } from "@/data/catalog";
import { PREVIEW } from "@/lib/mode";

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

/** The form on one side; the game being reviewed takes over the other, and the page's colour. */
function ReviewPage() {
  const { game: initial } = Route.useSearch();
  const [slug, setSlug] = useState(initial ?? "");
  const game = getGameBySlug(slug);

  return (
    <Page className="review-page" floor={game ? getFloor(game.slug) : null}>
      <div className="wrap review-split">
        <div className="review-side">
          <h1 className="display" data-split="">
            Drop a review
          </h1>
          <p className="lead">Pick a game, give it stars, set the vibe. Keep it honest.</p>
          <div className="review-art" aria-live="polite">
            {game ? (
              <figure key={game.slug}>
                <GameArt game={game} kind="cover" sizes="420px" eager />
                <figcaption>
                  <FitTitle>{game.title}</FitTitle>
                  <PainBar pain={game.pain} play />
                </figcaption>
              </figure>
            ) : (
              !PREVIEW && <p className="review-blank">Your game shows up here</p>
            )}
          </div>
        </div>
        <ReviewForm {...(initial ? { initialGameSlug: initial } : {})} onGameChange={setSlug} />
      </div>
    </Page>
  );
}
