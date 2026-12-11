import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, notFound, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { GameCard, PainPips, PosterArt } from "@/components/GameCard";
import { LibraryControl } from "@/components/LibraryControl";
import { ReviewForm } from "@/components/ReviewForm";
import { getGameBySlug, getGenreBySlug, getGenreLabel, type Game } from "@/data/catalog";
import { gameReviewsQueryOptions, type ReviewRow } from "@/lib/reviews";

export const Route = createFileRoute("/games/$slug")({
  beforeLoad: ({ params }) => {
    if (!getGameBySlug(params.slug)) throw notFound();
  },
  // A fresh page for each game, instead of updating the old one in place: the desktop
  // animations split the title into words, which React must not then edit (src/motion).
  remountDeps: ({ params }) => params,
  // Start loading the reviews (on link hover, thanks to defaultPreload: "intent") without
  // holding up the page: the game info is static, so it shows at once and only the reviews
  // panel waits. prefetchQuery never throws; the panel shows any error itself.
  loader: ({ context, params }) => {
    void context.queryClient.prefetchQuery(gameReviewsQueryOptions(params.slug));
  },
  head: ({ params }) => {
    const game = getGameBySlug(params.slug);
    const title = game ? `${game.title} — GameLarp` : "Game — GameLarp";
    const description = game?.description ?? "Game details, pain level, screenshots and reviews.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "article" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
    };
  },
  errorComponent: GameRouteError,
  notFoundComponent: () => (
    <section className="page-head">
      <div className="wrap narrow">
        <span className="sticker s2">404</span>
        <h1 className="gl-h1">
          Game <span className="hl">not found.</span>
        </h1>
        <p className="lead">We couldn&apos;t find that title in the GameLarp catalog.</p>
        <div className="btns">
          <Link
            className="btn"
            to="/library"
            search={{ genre: "all", pain: "all", sort: "featured" }}
          >
            Back to library →
          </Link>
        </div>
      </div>
    </section>
  ),
  component: GameDetailPage,
});

function GameRouteError({ error }: { error: unknown }) {
  const router = useRouter();
  return (
    <section className="page-head">
      <div className="wrap narrow">
        <h1 className="gl-h1">
          Couldn&apos;t load <span className="hl">this game</span>
        </h1>
        <p className="lead">
          {error instanceof Error ? error.message : "Something went wrong loading this page."}
        </p>
        <div className="btns">
          <button type="button" className="btn" onClick={() => void router.invalidate()}>
            Try again
          </button>
        </div>
      </div>
    </section>
  );
}

function renderStars(count: number): string {
  const filled = Math.max(0, Math.min(5, Math.round(count)));
  return "★".repeat(filled) + "☆".repeat(5 - filled);
}

function ReviewItem({ review }: { review: ReviewRow }) {
  const [revealed, setRevealed] = useState(!review.containsSpoilers);
  return (
    <article className="rev">
      <header>
        <b>{review.authorName}</b>
        <span className="rev-meta">
          {renderStars(review.rating)} · {review.vibe}
          {review.hoursPlayed !== null ? ` · ${review.hoursPlayed}h` : ""}
        </span>
      </header>
      {revealed ? (
        <p>{review.body}</p>
      ) : (
        <div className="spoiler-box">
          <span className="muted">⚠️ This review contains spoilers.</span>
          <button type="button" className="btn ghost sm" onClick={() => setRevealed(true)}>
            Reveal review
          </button>
        </div>
      )}
    </article>
  );
}

function GameDetailPage() {
  const { slug } = Route.useParams();
  const game = getGameBySlug(slug);
  const reviewsQuery = useQuery(gameReviewsQueryOptions(slug));
  const reviews = reviewsQuery.data ?? [];
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxIndex(null);
      if (!game) return;
      if (e.key === "ArrowRight") {
        setLightboxIndex((idx) => (idx === null ? null : (idx + 1) % game.screenshots.length));
      }
      if (e.key === "ArrowLeft") {
        setLightboxIndex((idx) =>
          idx === null ? null : (idx - 1 + game.screenshots.length) % game.screenshots.length,
        );
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxIndex, game]);

  if (!game) return null;

  const relatedGames = game.related
    .map((s) => getGameBySlug(s))
    .filter((g): g is Game => g !== undefined);
  const avgRating =
    reviews.length > 0 ? reviews.reduce((acc, r) => acc + r.rating, 0) / reviews.length : null;
  const activeLightboxUrl = lightboxIndex !== null ? game.screenshots[lightboxIndex] : undefined;

  return (
    <>
      <section className="game-hero">
        {game.heroUrl ? (
          // The banner is the largest thing on screen, so fetch it before other images.
          <img src={game.heroUrl} alt="" width={1920} height={620} fetchPriority="high" />
        ) : (
          <PosterArt game={game} variant="wide" />
        )}
        <div className="wrap">
          <span className="sticker">GAME SPOTLIGHT</span>
          <h1 className="gl-h1">{game.title}</h1>
          <div className="chips">
            <span>{game.year}</span>
            {game.genres.map((gSlug) => {
              const info = getGenreBySlug(gSlug);
              return (
                <Link key={gSlug} to="/genres/$genre" params={{ genre: gSlug }}>
                  {info?.emoji} {info?.name ?? gSlug}
                </Link>
              );
            })}
          </div>
          <p className="lead">“{game.tagline}”</p>
          <div className="btns">
            {game.officialUrl && (
              <a className="btn" href={game.officialUrl} target="_blank" rel="noopener noreferrer">
                Official page ↗
              </a>
            )}
            <LibraryControl gameSlug={game.slug} title={game.title} />
            <a className="btn ghost" href="#review">
              Write a review ★
            </a>
          </div>
        </div>
      </section>

      <div className="wrap">
        <div className="stat-row">
          <div className="glass">
            <small>Time sink</small>
            <b>{game.timeSink}</b>
          </div>
          <div className="glass">
            <small>Pain level</small>
            <b>
              <PainPips pain={game.pain} />
            </b>
          </div>
          <div className="glass">
            <small>Players</small>
            <b className="sm">{game.players}</b>
          </div>
          <div className="glass">
            <small>Released</small>
            <b>{game.year}</b>
          </div>
        </div>

        <div className="cols">
          <div>
            <div className="glass panel">
              <h2>About the game</h2>
              <p>{game.description}</p>
            </div>

            {game.screenshots.length > 0 && (
              <div className="glass panel">
                <h2>Screenshots</h2>
                <div className="shots">
                  {game.screenshots.map((url, idx) => (
                    <button
                      key={url}
                      type="button"
                      className="shot-btn"
                      onClick={() => setLightboxIndex(idx)}
                      aria-label={`Open ${game.title} screenshot ${idx + 1} full size`}
                    >
                      <img
                        src={url}
                        alt={`${game.title} screenshot ${idx + 1}`}
                        width={1600}
                        height={900}
                        loading="lazy"
                        decoding="async"
                      />
                    </button>
                  ))}
                </div>
                <p className="muted note">Swipe or scroll sideways. Click to open full size.</p>
              </div>
            )}

            {game.reqMin && game.reqRec && (
              <div className="glass panel">
                <h2>System requirements (PC)</h2>
                <div className="req">
                  <div>
                    <h3>Minimum</h3>
                    <ul>
                      {game.reqMin.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3>Recommended</h3>
                    <ul>
                      {game.reqRec.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}

            <div className="glass panel" id="review">
              <h2>Reviews</h2>
              {reviewsQuery.isPending ? (
                <div className="rating-empty" role="status">
                  <span>Loading reviews…</span>
                </div>
              ) : reviewsQuery.isError ? (
                <div className="form-error" role="alert">
                  <p>Couldn&apos;t load reviews: {reviewsQuery.error.message}</p>
                  <button
                    type="button"
                    className="btn ghost sm"
                    style={{ marginTop: 10 }}
                    onClick={() => void reviewsQuery.refetch()}
                  >
                    Try again
                  </button>
                </div>
              ) : avgRating === null ? (
                <div className="rating-empty">
                  <b>☆☆☆☆☆</b>
                  <span>No reviews yet. Be the first to rate {game.title}.</span>
                </div>
              ) : (
                <div className="rating-summary">
                  <b>{renderStars(avgRating)}</b>
                  <span>
                    {avgRating.toFixed(1)} / 5 from {reviews.length}{" "}
                    {reviews.length === 1 ? "review" : "reviews"}
                  </span>
                </div>
              )}

              {reviews.map((rev) => (
                <ReviewItem key={rev.id} review={rev} />
              ))}

              <h3 style={{ marginTop: 18 }}>Add your review</h3>
              <ReviewForm fixedGameSlug={game.slug} />
            </div>
          </div>

          <aside>
            {game.coverUrl ? (
              <img
                className="cover"
                src={game.coverUrl}
                alt={`${game.title} cover art`}
                width={600}
                height={900}
                loading="lazy"
                decoding="async"
              />
            ) : (
              <PosterArt game={game} variant="cover" />
            )}

            <div className="glass panel">
              <h2>Game info</h2>
              <table className="info">
                <tbody>
                  <tr>
                    <th>Developer</th>
                    <td>{game.developer}</td>
                  </tr>
                  {game.publisher && (
                    <tr>
                      <th>Publisher</th>
                      <td>{game.publisher}</td>
                    </tr>
                  )}
                  <tr>
                    <th>Platforms</th>
                    <td>{game.platforms}</td>
                  </tr>
                  <tr>
                    <th>Released</th>
                    <td>{game.year}</td>
                  </tr>
                  <tr>
                    <th>Genre</th>
                    <td>{game.genres.map(getGenreLabel).join(", ")}</td>
                  </tr>
                  <tr>
                    <th>Players</th>
                    <td>{game.players}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {relatedGames.length > 0 && (
              <div className="glass panel">
                <h2>Same energy</h2>
                {relatedGames.map((rel) => (
                  <Link
                    className="mini"
                    key={rel.slug}
                    to="/games/$slug"
                    params={{ slug: rel.slug }}
                  >
                    <b>{rel.title}</b>
                    <span>{rel.year}</span>
                  </Link>
                ))}
              </div>
            )}
          </aside>
        </div>

        {relatedGames.length > 0 && (
          <>
            <h2 className="title">
              More like <span className="hl">this</span>
            </h2>
            <div className="grid">
              {relatedGames.map((rel, i) => (
                <GameCard key={rel.slug} game={rel} index={i} />
              ))}
            </div>
          </>
        )}
      </div>

      {activeLightboxUrl && lightboxIndex !== null && (
        <div
          className="lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`${game.title} screenshot viewer`}
          onClick={() => setLightboxIndex(null)}
        >
          <div className="lightbox-inner" onClick={(e) => e.stopPropagation()}>
            <img src={activeLightboxUrl} alt={`${game.title} screenshot ${lightboxIndex + 1}`} />
            <div className="lightbox-bar">
              <button
                type="button"
                className="btn ghost sm"
                onClick={() =>
                  setLightboxIndex(
                    (lightboxIndex - 1 + game.screenshots.length) % game.screenshots.length,
                  )
                }
              >
                ← Prev
              </button>
              <span className="muted note">
                {lightboxIndex + 1} / {game.screenshots.length}
              </span>
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => setLightboxIndex((lightboxIndex + 1) % game.screenshots.length)}
              >
                Next →
              </button>
              <a
                className="btn ghost sm"
                href={activeLightboxUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open image ↗
              </a>
              <button type="button" className="btn sm" onClick={() => setLightboxIndex(null)}>
                Close ✕
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
