import { Link, createFileRoute, notFound, redirect, useRouter } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, ArrowUpRight, Columns2, Play, Star } from "lucide-react";
import { Suspense, lazy, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { FitTitle, GameArt, PainBar } from "@/components/GameArt";
import { GameCard } from "@/components/GameCard";
import { LibraryControl } from "@/components/LibraryControl";
import { Lightbox } from "@/components/Lightbox";
import { LostPage } from "@/components/LostPage";
import { Page } from "@/components/Page";
import { Atmosphere, Character, PosterArt } from "@/components/Poster";
import { ReviewForm } from "@/components/ReviewForm";
import { Reviews } from "@/components/Reviews";
import {
  getGameBySlug,
  getGenreLabel,
  isArchived,
  isPreviewed,
  resolveGames,
  steamShots,
  type Game,
} from "@/data/catalog";
import { loadDetails } from "@/data/details";
import { FACTS_SOURCE, MODE_LABELS, factsOf, modesOf } from "@/data/facts";
import { sceneOf } from "@/data/figures";
import { cutoutOf, posterStyle, titleStyle } from "@/data/posters";
import { useFeature } from "@/hooks/use-features";
import { usePrices } from "@/hooks/use-prices";
import { showDay } from "@/lib/days";
import { NO_FILTERS } from "@/lib/library-search";
import { PREVIEW, PREVIEW_MESSAGE } from "@/lib/mode";
import { sayPrice } from "@/lib/prices";
import { compareRequirements } from "@/lib/requirements";
import { similarGames } from "@/lib/similar";
import { gameReviewsQueryOptions, type ReviewRow } from "@/lib/reviews";
import { useScene } from "@/motion/backdrop";
import { receiveArt } from "@/motion/carry-art";
import { SplitText, gsap, useMotion } from "@/motion/core";
import { driftWithPointer } from "@/motion/pointer";
import { motionOn } from "@/motion/prefs";
import { stepIn } from "@/motion/step-in";

const PcAnswer = lazy(() => import("@/components/game/PcAnswer"));
const GamePrices = lazy(() => import("@/components/game/GamePrices"));
const Talk = lazy(() => import("@/components/community/Talk"));
const Trailer = lazy(() => import("@/components/game/Trailer"));

export const Route = createFileRoute("/games/$slug")({
  beforeLoad: ({ params }) => {
    const game = getGameBySlug(params.slug);
    if (!game) throw notFound();
    // An address it had before.
    if (game.slug !== params.slug) {
      throw redirect({ to: "/games/$slug", params: { slug: game.slug }, replace: true });
    }
  },
  // A fresh page for each game, instead of updating the old one in place: the animations split
  // the title into letters, which React must not then edit (src/motion).
  remountDeps: ({ params }) => params,
  // Start loading the reviews (on link hover, thanks to defaultPreload: "intent") without
  // holding up the page, which only waits for the game's own small file of details.
  // prefetchQuery never throws; the reviews panel shows any error itself.
  loader: async ({ context, params }) => {
    void context.queryClient.prefetchQuery(gameReviewsQueryOptions(params.slug));
    await loadDetails(resolveGames([params.slug]));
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
    <LostPage title="Game not found" text="That title isn't in the GameLarp catalog" />
  ),
  component: GameDetailPage,
});

function GameRouteError({ error }: { error: unknown }) {
  const router = useRouter();
  return (
    <LostPage
      title="Couldn't load this game"
      text={error instanceof Error ? error.message : "Something went wrong loading this page."}
      onRetry={() => void router.invalidate()}
    />
  );
}

function GameDetailPage() {
  const { slug } = Route.useParams();
  const game = getGameBySlug(slug);
  const more = useFeature("picks");
  const community = useFeature("community");
  const { all: prices } = usePrices();
  const [editing, setEditing] = useState<ReviewRow>();
  const write = useRef<HTMLDivElement>(null);
  if (!game) return null;

  const related = more ? similarGames(game, 8) : resolveGames(game.related);
  return (
    <Page className="game" game={game.slug}>
      <div>
        <Banner game={game} />
        <section className="wrap game-about">
          <div className="game-cover" data-tilt="">
            <div data-clip="">
              <GameArt
                game={game}
                kind="cover"
                sizes="(max-width: 768px) 60vw, 380px"
                alt={`${game.title} cover art`}
              />
            </div>
          </div>
          <div>
            <h2 className="sr-only">About the game</h2>
            {isPreviewed(game) && (
              <p className="lead">
                This is your draft, in this tab only.{" "}
                <Link className="text-link" to="/admin" search={{ view: "games", game: game.slug }}>
                  Back to editing
                </Link>
              </p>
            )}
            {isArchived(game) && (
              <p className="lead">
                No longer in the catalog. The page stays for everyone who played it
              </p>
            )}
            <p className="game-text" data-split="">
              {game.description}
            </p>
            <GameFacts game={game} />
          </div>
        </section>
        {game.screenshots.length > 0 && <Film game={game} />}
        {game.reqMin && <Requirements game={game} min={game.reqMin} rec={game.reqRec ?? []} />}
        {prices.data && prices.data.state !== "OFF" && (
          <section className="wrap game-prices" id="prices">
            <h2 className="display" data-split="">
              What it costs
            </h2>
            <Suspense fallback={<div className="ghost-box" />}>
              <GamePrices game={game} />
            </Suspense>
          </section>
        )}
        <section className="wrap game-reviews" id="review">
          <div>
            <h2 className="display" data-split="">
              Reviews
            </h2>
            {PREVIEW ? (
              <p className="form-note">{PREVIEW_MESSAGE}</p>
            ) : (
              <Reviews
                gameSlug={game.slug}
                title={game.title}
                onEdit={(review) => {
                  setEditing(review);
                  write.current?.scrollIntoView({ block: "center" });
                }}
              />
            )}
          </div>
          {!PREVIEW && (
            <div className="game-write" ref={write}>
              <h3>{editing ? "Change your review" : "Add your review"}</h3>
              <ReviewForm
                key={editing?.id}
                fixedGameSlug={game.slug}
                editing={editing}
                onEdited={() => setEditing(undefined)}
              />
            </div>
          )}
        </section>
        {community && (
          <section className="wrap game-talk">
            <h2 className="display" data-split="">
              Talk about it
            </h2>
            <Suspense fallback={<div className="ghost-box" />}>
              <Talk game={game.slug} />
            </Suspense>
            {modesOf(game).some((mode) => mode !== "solo") && (
              <Link
                className="text-link"
                to="/community"
                search={{ view: "finder", game: game.slug }}
              >
                Find people to play it with
              </Link>
            )}
          </section>
        )}
        {related.length > 0 && (
          <section className="wrap game-related">
            <h2 className="display" data-split="">
              Same energy
            </h2>
            <ul className="grid four" data-cards="">
              {related.map((rel) => (
                <li key={rel.slug}>
                  <GameCard game={rel} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Page>
  );
}

/** The catalog's own facts first, then what the store page adds. */
function GameFacts({ game }: { game: Game }) {
  const discovery = useFeature("discovery");
  const facts = discovery ? factsOf(game) : undefined;
  const app = facts?.app ? `https://store.steampowered.com/app/${facts.app}/` : undefined;
  const by = (name: string, search: { studio?: string; publisher?: string }) =>
    discovery ? (
      <Link to="/library" search={{ ...NO_FILTERS, ...search }}>
        {name}
      </Link>
    ) : (
      name
    );
  return (
    <>
      <dl className="facts" data-rise="">
        <Fact name="Time sink" value={game.timeSink} />
        {game.fullTime && <Fact name="Time to do everything" value={game.fullTime} />}
        <Fact name="Players" value={game.players} />
        {discovery && modesOf(game).length > 0 && (
          <Fact
            name="Ways to play"
            value={modesOf(game)
              .map((mode) => MODE_LABELS[mode])
              .join(", ")}
          />
        )}
        <Fact
          name="Released"
          value={facts?.released ? showDay(facts.released) : String(game.year)}
        />
        <Fact name="Developer" value={by(game.developer, { studio: game.developer })} />
        {game.publisher && (
          <Fact name="Publisher" value={by(game.publisher, { publisher: game.publisher })} />
        )}
        <Fact name="Platforms" value={game.platforms} />
        <Price game={game} store={app} />
        {facts?.pad && (
          <Fact
            name="Controller on PC"
            value={facts.pad === "full" ? "Full support" : "Works in part of the game"}
          />
        )}
        {facts?.cross && <Fact name="Crossplay" value="Yes, across platforms" />}
        {facts && facts.dlc > 0 && (
          <Fact
            name="Add-ons"
            value={
              facts.addons ? (
                facts.addons.join(", ")
              ) : app ? (
                <a href={`${app}#gameAreaDLCSection`} target="_blank" rel="noopener noreferrer">
                  {facts.dlc} on Steam
                </a>
              ) : (
                facts.dlc
              )
            }
          />
        )}
      </dl>
      {/* What somebody typed in here isn't Steam's word. */}
      {facts && !game.facts && (
        <p className="meta facts-source">
          <span>
            Ways to play, controller and add-ons are from {FACTS_SOURCE.name}
            {facts.edition && `, for ${facts.edition}`}, checked {showDay(FACTS_SOURCE.updated)}
          </span>
        </p>
      )}
      {game.igdb && (
        <p className="meta facts-source">
          <span>
            Some details or pictures are from{" "}
            <a href={game.igdb} target="_blank" rel="noreferrer">
              IGDB
            </a>
          </span>
        </p>
      )}
    </>
  );
}

/** The lowest price in the player's country, or the store that knows it. */
function Price({ game, store }: { game: Game; store: string | undefined }) {
  const { all } = usePrices();
  const best = all.data?.games.find((one) => one.gameSlug === game.slug);
  if (best && all.data?.currency) {
    const { currency, digits } = all.data;
    return (
      <Fact
        name="Price"
        value={
          <a href="#prices">
            {best.kind === "PAID" && "From "}
            {sayPrice({ ...best, currency, digits, available: true })}
            {best.kind === "PAID" && best.cut > 0 && `, ${best.cut}% off`}
          </a>
        }
      />
    );
  }
  return store ? (
    <Fact
      name="Price"
      value={
        <a href={store} target="_blank" rel="noopener noreferrer">
          See it on Steam
        </a>
      }
    />
  ) : null;
}

function Fact({ name, value }: { name: string; value: ReactNode }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** The game's art across the screen, its title stretched to fit, and its pain bar like a boss's. */
function Banner({ game }: { game: Game }) {
  const ref = useRef<HTMLElement>(null);
  const received = useRef(false);
  const discovery = useFeature("discovery");
  const [lost, setLost] = useState(false);
  const cut = lost ? undefined : cutoutOf(game);
  const figure = lost || cut ? undefined : sceneOf(game);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!motionOn || !el) return;
    received.current = receiveArt(
      game.slug,
      el.querySelector<HTMLElement>(".banner-art")!,
      el.querySelector<HTMLElement>(".banner-copy")!,
    );
  }, [game.slug]);
  useScene(ref);

  useMotion(ref, () => {
    const fit = ref.current!.querySelector<HTMLElement>(".fit")!;
    const { chars } = SplitText.create(fit, {
      type: "words,chars",
      mask: "chars",
      charsClass: "char",
    });
    const start = received.current ? 0.35 : 0.2;
    // When the art has just grown out of a card it is already in place and must not jump.
    if (!received.current) gsap.from(".banner-art .poster", { scale: 1.06, duration: 1.2 });
    const timeline = gsap
      .timeline({ delay: start })
      .fromTo(fit, { "--grow": 0.45 }, { "--grow": 1, duration: 1.1 }, 0)
      .from(chars, { yPercent: 150, stagger: 0.018, duration: 0.9 }, 0)
      .from(".banner-row > *", { y: 28, autoAlpha: 0, stagger: 0.07 }, 0.3)
      .from(".banner-boss", { autoAlpha: 0, y: 16 }, 0.5);
    stepIn(timeline, ref.current!, fit, 0.1);
    // Scrolling away, the figure stays with the reader a little longer than what is behind it.
    const front = ref.current!.querySelector(".front");
    if (front) {
      gsap.to(front, {
        yPercent: 7,
        ease: "none",
        scrollTrigger: { trigger: ref.current, start: "top top", end: "bottom top", scrub: true },
      });
    }
    return driftWithPointer(ref.current!, ref.current!.querySelector<HTMLElement>(".drift")!);
  });

  return (
    <header className="banner" ref={ref} style={posterStyle(game, cut)}>
      <div className="banner-art" data-banner="">
        <div className="drift">
          <PosterArt game={game} cut={cut} figure={figure} onLost={() => setLost(true)} />
        </div>
        <Atmosphere game={game} cut={cut} figure={figure} paused={!motionOn} />
      </div>
      <div className="wrap banner-copy">
        <div className="banner-set">
          <h1 className="banner-title" style={titleStyle(game, cut)}>
            <FitTitle>{game.title}</FitTitle>
          </h1>
          {cut && <Character game={game} cut={cut} onLost={() => setLost(true)} />}
          <div className="banner-row">
            <p className="slide-tag">{game.tagline}</p>
            <ul className="badges">
              {game.genres.map((genre) => (
                <li key={genre}>
                  <Link to="/genres/$genre" params={{ genre }}>
                    {getGenreLabel(genre)}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="btns">
              <LibraryControl gameSlug={game.slug} title={game.title} />
              {discovery && (
                <Link className="btn ghost" to="/compare" search={{ games: game.slug }}>
                  <Columns2 aria-hidden="true" />
                  Compare
                </Link>
              )}
              <a className="btn ghost" href="#review">
                <Star aria-hidden="true" />
                Review it
              </a>
              {game.officialUrl && (
                <a
                  className="btn ghost"
                  href={game.officialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Official page
                  <ArrowUpRight aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
          <div className="banner-boss boss">
            <span>Pain level</span>
            <PainBar pain={game.pain} play />
            <span aria-hidden="true">{game.pain} of 5</span>
          </div>
        </div>
      </div>
    </header>
  );
}

/** Screenshots as a strip of film: swipe, scroll or use the arrows; a click opens one full size. */
function Film({ game }: { game: Game }) {
  const strip = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState<{ index: number; from: DOMRect } | null>(null);
  const [trailer, setTrailer] = useState(false);
  const discovery = useFeature("discovery");

  function slide(step: number) {
    const el = strip.current;
    const item = el?.firstElementChild as HTMLElement | null | undefined;
    if (el && item) {
      el.scrollBy({ left: step * item.offsetWidth, behavior: motionOn ? "smooth" : "instant" });
    }
  }

  return (
    <section className="film" aria-labelledby="film-title">
      <header className="wrap split-head">
        <h2 id="film-title" className="display" data-split="">
          Screenshots
        </h2>
        <div className="film-ctl">
          {game.trailer && discovery && (
            <button type="button" className="btn ghost" onClick={() => setTrailer(true)}>
              <Play aria-hidden="true" />
              Trailer
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            aria-label="Scroll back"
            onClick={() => slide(-1)}
          >
            <ArrowLeft aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Scroll on"
            onClick={() => slide(1)}
          >
            <ArrowRight aria-hidden="true" />
          </button>
        </div>
      </header>
      <ul className="film-strip" ref={strip} data-rise="">
        {game.screenshots.map((url, i) => (
          <li key={url}>
            <button
              type="button"
              aria-label={`Open ${game.title} screenshot ${i + 1} full size`}
              onClick={(e) => setOpen({ index: i, from: e.currentTarget.getBoundingClientRect() })}
            >
              <img
                src={url}
                srcSet={steamShots(url)}
                sizes="(max-width: 1119px) 84vw, 940px"
                alt={`${game.title} screenshot ${i + 1}`}
                width={1600}
                height={900}
                loading="lazy"
                decoding="async"
                draggable={false}
              />
            </button>
          </li>
        ))}
      </ul>
      {trailer && (
        <Suspense fallback={null}>
          <Trailer game={game} onClose={() => setTrailer(false)} />
        </Suspense>
      )}
      {open && (
        <Lightbox
          title={game.title}
          urls={game.screenshots}
          start={open.index}
          from={open.from}
          onClose={(index) => {
            setOpen(null);
            const item = strip.current?.children[index]?.querySelector("button");
            item?.focus({ preventScroll: true });
            item?.scrollIntoView({ block: "nearest", inline: "center" });
          }}
        />
      )}
    </section>
  );
}

function Requirements({ game, min, rec }: { game: Game; min: string[]; rec: string[] }) {
  const discovery = useFeature("discovery");
  return (
    <section className="wrap specs">
      <h2 className="display" data-split="">
        Can you run it
      </h2>
      <table>
        <caption className="sr-only">System requirements (PC)</caption>
        <thead>
          <tr>
            <th scope="col">PC</th>
            <th scope="col">Minimum</th>
            {rec.length > 0 && <th scope="col">Recommended</th>}
          </tr>
        </thead>
        <tbody>
          {compareRequirements(min, rec).map((row) => (
            <tr key={row.label}>
              <th scope="row">{row.label}</th>
              <td>{row.min || "–"}</td>
              {rec.length > 0 && <td>{row.rec || "–"}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {discovery && (
        <Suspense fallback={<div className="ghost-box" />}>
          <PcAnswer game={game} />
        </Suspense>
      )}
    </section>
  );
}
