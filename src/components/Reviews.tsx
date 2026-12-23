import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageSquare, Star } from "lucide-react";
import { useState } from "react";
import { PlayerName } from "@/components/community/PlayerName";
import { PostMenu, Reactions, Spoilable } from "@/components/community/PostTools";
import { Replies } from "@/components/community/Replies";
import { gameReviewsQueryOptions, type ReviewRow } from "@/lib/reviews";
import { VIBES, getVibe } from "@/lib/vibes";

const DATE = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

export function Stars({ value }: { value: number }) {
  return (
    <span className="stars-row" role="img" aria-label={`${value.toFixed(1)} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={n <= Math.round(value) ? "lit" : undefined} aria-hidden="true" />
      ))}
    </span>
  );
}

/** A game's published reviews with their average, or whatever is standing in for them. */
export function Reviews({
  gameSlug,
  title,
  onEdit,
}: {
  gameSlug: string;
  title: string;
  /** Puts the player's own review back into the form. */
  onEdit?: (review: ReviewRow) => void;
}) {
  const query = useQuery(gameReviewsQueryOptions(gameSlug));

  if (query.isPending) {
    return (
      <div className="reviews" role="status">
        <span className="sr-only">Loading reviews</span>
        <div className="ghost-box" />
        <div className="ghost-box" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="form-error" role="alert">
        <p>Couldn&apos;t load reviews: {query.error.message}</p>
        <button type="button" className="btn sm ghost" onClick={() => void query.refetch()}>
          Try again
        </button>
      </div>
    );
  }
  const reviews = query.data;
  if (reviews.length === 0) {
    return (
      <div className="empty small">
        <h3>No reviews yet</h3>
        <p>Be the first to say what {title} is really like</p>
      </div>
    );
  }

  const average = reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length;
  return (
    <div className="reviews">
      <div className="score">
        <strong>{average.toFixed(1)}</strong>
        <div>
          <Stars value={average} />
          <p className="meta">
            {reviews.length} {reviews.length === 1 ? "review" : "reviews"}
          </p>
        </div>
        <ul className="score-vibes">
          {VIBES.map(({ value, label, icon: Icon }) => {
            const count = reviews.filter((r) => r.vibe === value).length;
            return (
              <li key={value} className={count ? undefined : "none"}>
                <Icon aria-hidden="true" />
                {label}
                <span>{count}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <ul className="review-list">
        {reviews.map((review) => (
          <li key={review.id}>
            <ReviewItem review={review} onEdit={onEdit} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function ReviewItem({
  review,
  onEdit,
}: {
  review: ReviewRow;
  onEdit: ((review: ReviewRow) => void) | undefined;
}) {
  const queryClient = useQueryClient();
  const [answers, setAnswers] = useState(false);
  const vibe = getVibe(review.vibe);
  const Icon = vibe?.icon;
  const { community } = review;
  const reload = () =>
    void queryClient.invalidateQueries({ queryKey: ["reviews", review.gameSlug] });
  return (
    <article className="rev">
      <header>
        {community?.player ? <PlayerName player={community.player} /> : <b>{review.authorName}</b>}
        <Stars value={review.rating} />
        <p className="meta">
          <span className="rev-vibe">
            {Icon && <Icon aria-hidden="true" />}
            {vibe?.label ?? review.vibe}
          </span>
          {review.hoursPlayed !== null && <span>{review.hoursPlayed}h played</span>}
          <span>{DATE.format(new Date(review.createdAt))}</span>
          {community?.editedAt && <span>Changed since</span>}
        </p>
      </header>
      <Spoilable key={String(review.containsSpoilers)} spoilers={review.containsSpoilers}>
        {review.body}
      </Spoilable>
      {community && (
        <div className="post-tools">
          <Reactions type="REVIEW" id={review.id} mine={community.mine} received={community} />
          <button
            type="button"
            className="chip"
            aria-expanded={answers}
            onClick={() => setAnswers(!answers)}
          >
            <MessageSquare aria-hidden="true" />
            {community.replies === 0
              ? "Answer"
              : community.replies === 1
                ? "1 answer"
                : `${community.replies} answers`}
          </button>
          <PostMenu
            type="REVIEW"
            target={String(review.id)}
            what="review"
            mine={community.mine}
            player={community.player}
            {...(onEdit ? { onEdit: () => onEdit(review) } : {})}
            onDeleted={reload}
          />
        </div>
      )}
      {answers && <Replies type="REVIEW" id={review.id} onChanged={reload} />}
    </article>
  );
}
