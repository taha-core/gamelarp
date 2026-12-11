import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { GAMES_AZ, VIBE_OPTIONS, getGameBySlug } from "@/data/catalog";
import { notify } from "@/lib/notify";
import { submitReview, validateReviewInput } from "@/lib/reviews";

interface ReviewFormProps {
  fixedGameSlug?: string;
  initialGameSlug?: string;
  onSubmitted?: () => void;
}

export function ReviewForm({ fixedGameSlug, initialGameSlug, onSubmitted }: ReviewFormProps) {
  const queryClient = useQueryClient();
  const [gameSlug, setGameSlug] = useState(fixedGameSlug ?? initialGameSlug ?? "");
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [vibe, setVibe] = useState<string>("🔥 Peak");
  const [authorName, setAuthorName] = useState("");
  const [hoursRaw, setHoursRaw] = useState("");
  const [body, setBody] = useState("");
  const [containsSpoilers, setContainsSpoilers] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedGameSlug, setSavedGameSlug] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSavedGameSlug(null);

    const targetSlug = fixedGameSlug ?? gameSlug;
    const validation = validateReviewInput({
      gameSlug: targetSlug,
      rating,
      vibe,
      authorName,
      hoursRaw,
      body,
    });
    if (!validation.ok) {
      setError(validation.error);
      return;
    }

    setSubmitting(true);
    try {
      await submitReview({ ...validation.data, containsSpoilers });
      await queryClient.invalidateQueries({ queryKey: ["reviews", targetSlug] });
      notify.success("Review posted!");
      setSavedGameSlug(targetSlug);
      setRating(0);
      setHoverRating(0);
      setAuthorName("");
      setHoursRaw("");
      setBody("");
      setContainsSpoilers(false);
      onSubmitted?.();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not save your review.";
      setError(message);
      notify.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  const savedGame = savedGameSlug ? getGameBySlug(savedGameSlug) : undefined;

  return (
    <form className="review glass" onSubmit={handleSubmit} noValidate>
      {!fixedGameSlug && (
        <label className="fld wide">
          <span>Which game?</span>
          <select
            name="game"
            value={gameSlug}
            onChange={(e) => setGameSlug(e.target.value)}
            required
          >
            <option value="">Pick a game…</option>
            {GAMES_AZ.map((g) => (
              <option key={g.slug} value={g.slug}>
                {g.title}
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="fld wide">
        <span>Your rating</span>
        <div className="stars" role="radiogroup" aria-label="Star rating">
          {[1, 2, 3, 4, 5].map((star) => {
            const lit = star <= (hoverRating || rating);
            return (
              <button
                key={star}
                type="button"
                role="radio"
                aria-checked={rating === star}
                aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
                className={`star-btn${lit ? " lit" : ""}`}
                onMouseEnter={() => setHoverRating(star)}
                onMouseLeave={() => setHoverRating(0)}
                onClick={() => setRating(star)}
              >
                ★
              </button>
            );
          })}
        </div>
      </div>

      <div className="fld wide">
        <span>The vibe</span>
        <div className="vibes" role="group" aria-label="Review vibe">
          {VIBE_OPTIONS.map((opt) => (
            <button
              key={opt}
              type="button"
              className="vibe-btn"
              aria-pressed={vibe === opt}
              onClick={() => setVibe(opt)}
            >
              {opt}
            </button>
          ))}
        </div>
      </div>

      <label className="fld">
        <span>Name or handle</span>
        <input
          name="authorName"
          value={authorName}
          onChange={(e) => setAuthorName(e.target.value)}
          required
          maxLength={40}
          placeholder="e.g. firelink_andy"
        />
      </label>

      <label className="fld">
        <span>Hours played</span>
        <input
          name="hoursPlayed"
          type="number"
          min={0}
          max={9999}
          value={hoursRaw}
          onChange={(e) => setHoursRaw(e.target.value)}
          placeholder="optional"
        />
      </label>

      <label className="fld wide">
        <span>Your review</span>
        <textarea
          name="body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          required
          minLength={20}
          maxLength={1200}
          rows={5}
          placeholder="No cap: what hit, what didn't, would you replay?"
        />
      </label>

      <label className="chk">
        <input
          type="checkbox"
          checked={containsSpoilers}
          onChange={(e) => setContainsSpoilers(e.target.checked)}
        />
        Contains spoilers
      </label>

      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}

      {savedGame && !fixedGameSlug && (
        <div className="form-success" role="status">
          <strong>Review live for {savedGame.title}!</strong>
          <Link className="btn sm" to="/games/$slug" params={{ slug: savedGame.slug }}>
            See it on {savedGame.title} →
          </Link>
        </div>
      )}

      <button className="btn" type="submit" disabled={submitting}>
        {submitting ? "Posting…" : "Post review ✨"}
      </button>
      <p className="muted note">
        Reviews publish straight to the game page so everyone can see your take.
      </p>
    </form>
  );
}
