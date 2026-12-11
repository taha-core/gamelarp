import { Link, createFileRoute } from "@tanstack/react-router";
import { GameCard, GenreTile } from "@/components/GameCard";
import { CATALOG, GAMES, GENRES, getGameBySlug, type Game } from "@/data/catalog";

const TITLE = "GameLarp — Find Your Next Larp";
const DESCRIPTION =
  "Browse 60 legendary and hidden-gem games, check the pain level and drop your own review.";

export const Route = createFileRoute("/")({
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
  component: HomePage,
});

function resolveGames(slugs: readonly string[]): Game[] {
  return slugs.map((s) => getGameBySlug(s)).filter((g): g is Game => g !== undefined);
}

function HomePage() {
  const eldenRing = getGameBySlug("elden-ring");
  const sekiro = getGameBySlug("sekiro");
  const cyberpunk = getGameBySlug("cyberpunk");
  const freshDrops = resolveGames(CATALOG.freshDrops);
  const trending = resolveGames(CATALOG.trending);
  const tickerItems = [...CATALOG.ticker, ...CATALOG.ticker];

  return (
    <>
      <section className="hero">
        <div className="wrap hero-grid">
          <div>
            <span className="sticker">NEW · {GAMES.length} GAMES</span>
            <h1 className="gl-h1">
              FIND YOUR NEXT <span className="hl">LARP.</span>
            </h1>
            <p className="lead">
              Legendary adventures, hidden indie gems and unforgettable worlds. Browse real
              screenshots, check the pain level before you commit, and drop your own review.
            </p>
            <div className="btns">
              <Link
                className="btn"
                to="/library"
                search={{ genre: "all", pain: "all", sort: "featured" }}
              >
                Explore library →
              </Link>
              <Link className="btn ghost" to="/review" search={{ game: undefined }}>
                Write a review
              </Link>
            </div>
            <div className="stats">
              <div>
                <b data-count={GAMES.length}>{GAMES.length}</b>
                <span>Games</span>
              </div>
              <div>
                <b data-count={GENRES.length}>{GENRES.length}</b>
                <span>Genres</span>
              </div>
            </div>
          </div>
          <div className="collage" aria-hidden="true">
            {eldenRing?.coverUrl && (
              <img className="c1" src={eldenRing.coverUrl} alt="" width={600} height={900} />
            )}
            {sekiro?.coverUrl && (
              <img className="c2" src={sekiro.coverUrl} alt="" width={600} height={900} />
            )}
            {cyberpunk?.coverUrl && (
              <img className="c3" src={cyberpunk.coverUrl} alt="" width={600} height={900} />
            )}
            <span className="sticker s2">PAIN LEVEL 5/5 💀</span>
            <span className="sticker s3">would replay ✨</span>
          </div>
        </div>
      </section>

      <div className="ticker" aria-hidden="true">
        <div>
          {tickerItems.map((title, idx) => (
            <span key={`${title}-${idx}`}>{title}</span>
          ))}
        </div>
      </div>

      <section className="gl-section">
        <div className="wrap">
          <h2 className="title">
            Fresh <span className="hl">drops</span> 🔥
          </h2>
          <div className="strip">
            {freshDrops.map((game, i) => (
              <GameCard key={game.slug} game={game} index={i} />
            ))}
          </div>
        </div>
      </section>

      <section className="gl-section">
        <div className="wrap">
          <h2 className="title">
            Pick your <span className="hl">lane</span>
          </h2>
          <div className="tiles">
            {GENRES.map((genre, i) => (
              <GenreTile key={genre.slug} genre={genre} index={i} />
            ))}
          </div>
        </div>
      </section>

      <section className="gl-section">
        <div className="wrap">
          <h2 className="title">
            Quick <span className="hl">picks</span>
          </h2>
          <div className="picks">
            {CATALOG.quickPicks.map((group) => (
              <div className="glass panel" key={group.title}>
                <h3>{group.title}</h3>
                <p className="muted" style={{ marginBottom: 12 }}>
                  {group.subtitle}
                </p>
                {resolveGames(group.games).map((game) => (
                  <Link
                    className="mini"
                    key={game.slug}
                    to="/games/$slug"
                    params={{ slug: game.slug }}
                  >
                    <b>{game.title}</b>
                    <span>{game.timeSink}</span>
                  </Link>
                ))}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="gl-section">
        <div className="wrap">
          <h2 className="title">
            Trending <span className="hl">now</span>
          </h2>
          <div className="grid">
            {trending.map((game, i) => (
              <GameCard key={game.slug} game={game} index={i} />
            ))}
          </div>
          <p className="center">
            <Link
              className="btn"
              to="/library"
              search={{ genre: "all", pain: "all", sort: "featured" }}
            >
              See all {GAMES.length} games
            </Link>
          </p>
        </div>
      </section>

      <section className="gl-section">
        <div className="wrap">
          <div className="cta glass">
            <h2>
              Played something? <span className="hl">Spill.</span>
            </h2>
            <p>Rate it, pick a vibe and tell everyone if it is peak or mid.</p>
            <Link className="btn" to="/review" search={{ game: undefined }}>
              Drop a review ★
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
