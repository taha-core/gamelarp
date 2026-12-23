import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Star } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { GAMES_AZ, VIBE_OPTIONS, getGameBySlug } from "@/data/catalog";
import { useSession } from "@/hooks/use-account";
import { useFeature } from "@/hooks/use-features";
import { PREVIEW, PREVIEW_MESSAGE } from "@/lib/mode";
import { notify } from "@/lib/notify";
import { changeReview, submitReview, validateReviewInput, type ReviewRow } from "@/lib/reviews";
import { VIBES } from "@/lib/vibes";

interface ReviewFormProps {
  fixedGameSlug?: string;
  initialGameSlug?: string;
  onGameChange?: (gameSlug: string) => void;
  /** The player's own review, to change instead of posting a new one. */
  editing?: ReviewRow | undefined;
  onEdited?: () => void;
}

export function ReviewForm({
  fixedGameSlug,
  initialGameSlug,
  onGameChange,
  editing,
  onEdited,
}: ReviewFormProps) {
  const queryClient = useQueryClient();
  const [gameSlug, setGameSlug] = useState(fixedGameSlug ?? initialGameSlug ?? "");
  const [title, setTitle] = useState(getGameBySlug(gameSlug)?.title ?? "");
  const titles = useId();
  const [rating, setRating] = useState(editing?.rating ?? 0);
  const [hoverRating, setHoverRating] = useState(0);
  const [vibe, setVibe] = useState<string>(editing?.vibe ?? VIBE_OPTIONS[0]!);
  const [authorName, setAuthorName] = useState("");
  const [hoursRaw, setHoursRaw] = useState(String(editing?.hoursPlayed ?? ""));
  const [body, setBody] = useState(editing?.body ?? "");
  const [containsSpoilers, setContainsSpoilers] = useState(editing?.containsSpoilers ?? false);
  const { user } = useSession();
  const signed = useFeature("community") && user !== null;
  const [asGuest, setAsGuest] = useState(false);
  const asPlayer = signed && (editing !== undefined || !asGuest);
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
      authorName: asPlayer ? user.username : authorName,
      hoursRaw,
      body,
    });
    if (!validation.ok) {
      setError(validation.error);
      return;
    }

    setSubmitting(true);
    try {
      const review = { ...validation.data, containsSpoilers, asPlayer };
      if (editing) await changeReview(editing.id, review);
      else await submitReview(review);
      await queryClient.invalidateQueries({ queryKey: ["reviews", targetSlug] });
      notify.success(editing ? "Review changed" : "Review posted");
      if (editing) {
        onEdited?.();
        return;
      }
      setSavedGameSlug(targetSlug);
      setRating(0);
      setHoverRating(0);
      setAuthorName("");
      setHoursRaw("");
      setBody("");
      setContainsSpoilers(false);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not save your review.";
      setError(message);
      notify.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  const savedGame = savedGameSlug ? getGameBySlug(savedGameSlug) : undefined;

  if (PREVIEW) return <p className="form-note">{PREVIEW_MESSAGE}</p>;

  return (
    <form className="form" onSubmit={handleSubmit} onInput={() => setError(null)} noValidate>
      {!fixedGameSlug && (
        <label className="fld wide">
          <span>Which game</span>
          <input
            name="game"
            list={titles}
            placeholder="Start typing a title"
            autoComplete="off"
            value={title}
            onChange={(e) => {
              const typed = e.target.value.trim().toLowerCase();
              const slug = GAMES_AZ.find((g) => g.title.toLowerCase() === typed)?.slug ?? "";
              setTitle(e.target.value);
              setGameSlug(slug);
              onGameChange?.(slug);
            }}
            required
          />
          <datalist id={titles}>
            {GAMES_AZ.map((g) => (
              <option key={g.slug} value={g.title} />
            ))}
          </datalist>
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
                onClick={() => {
                  setRating(star);
                  setError(null);
                }}
              >
                <Star aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </div>

      <div className="fld wide">
        <span>The vibe</span>
        <div className="vibes" role="group" aria-label="Review vibe">
          {VIBES.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              aria-pressed={vibe === value}
              onClick={() => setVibe(value)}
            >
              <Icon aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {asPlayer ? (
        <div className="fld signed">
          <span>Signed as</span>
          <p>{user.username}</p>
          {!editing && (
            <button type="button" className="text-link" onClick={() => setAsGuest(true)}>
              Use another name instead
            </button>
          )}
        </div>
      ) : (
        <label className="fld">
          <span>Name or handle</span>
          <input
            name="authorName"
            value={authorName}
            onChange={(e) => setAuthorName(e.target.value)}
            required
            maxLength={40}
            placeholder="firelink_andy"
          />
          {signed && (
            <small>It won&apos;t be tied to your account, so you can&apos;t change it</small>
          )}
        </label>
      )}

      <label className="fld">
        <span>Hours played, if you know</span>
        <input
          name="hoursPlayed"
          type="number"
          inputMode="numeric"
          min={0}
          max={9999}
          value={hoursRaw}
          onChange={(e) => setHoursRaw(e.target.value)}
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
          placeholder="No cap: what hit, what didn't, would you replay"
        />
        <small className="fld-count">{body.length} / 1200</small>
      </label>

      <label className="chk wide">
        <input
          type="checkbox"
          checked={containsSpoilers}
          onChange={(e) => setContainsSpoilers(e.target.checked)}
        />
        <span>It has spoilers</span>
      </label>

      {error && (
        <div className="form-error wide" role="alert">
          {error}
        </div>
      )}

      {savedGame && !fixedGameSlug && (
        <div className="form-success wide" role="status">
          <strong>Your review of {savedGame.title} is live</strong>
          <Link className="btn sm" to="/games/$slug" params={{ slug: savedGame.slug }}>
            See it on the game page
            <ArrowUpRight aria-hidden="true" />
          </Link>
        </div>
      )}

      <div className="wide form-end">
        <button className="btn" type="submit" disabled={submitting} aria-busy={submitting}>
          {editing ? "Save the changes" : submitting ? "Posting" : "Post review"}
        </button>
        {editing ? (
          <button className="btn ghost" type="button" onClick={onEdited}>
            Cancel
          </button>
        ) : (
          <p className="meta">Goes straight to the game page for everyone to see</p>
        )}
      </div>
    </form>
  );
}
