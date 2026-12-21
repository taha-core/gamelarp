import { Link, createFileRoute, notFound, useRouter } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, ArrowUpRight, Star } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { FitTitle, GameArt, PainBar } from "@/components/GameArt";
import { GameCard } from "@/components/GameCard";
import { LibraryControl } from "@/components/LibraryControl";
import { Lightbox } from "@/components/Lightbox";
import { LostPage } from "@/components/LostPage";
import { Page } from "@/components/Page";
import { ReviewForm } from "@/components/ReviewForm";
import { Reviews } from "@/components/Reviews";
import { getFloor, getGameBySlug, getGenreLabel, resolveGames, type Game } from "@/data/catalog";
import { compareRequirements } from "@/lib/requirements";
import { gameReviewsQueryOptions } from "@/lib/reviews";
import { receiveArt } from "@/motion/carry-art";
import { DESKTOP, SplitText, gsap, useMotion } from "@/motion/core";
import { motionOn } from "@/motion/prefs";

export const Route = createFileRoute("/games/$slug")({
  beforeLoad: ({ params }) => {
    if (!getGameBySlug(params.slug)) throw notFound();
  },
  // A fresh page for each game, instead of updating the old one in place: the animations split
  // the title into letters, which React must not then edit (src/motion).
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
  if (!game) return null;

  const related = resolveGames(game.related);
  return (
    <Page className="game" floor={getFloor(game.slug)}>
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
            <span className="gcard-light" aria-hidden="true" />
          </div>
          <div>
            <h2 className="sr-only">About the game</h2>
            <p className="game-text" data-split="">
              {game.description}
            </p>
            <dl className="facts" data-rise="">
              <Fact name="Time sink" value={game.timeSink} />
              <Fact name="Players" value={game.players} />
              <Fact name="Released" value={String(game.year)} />
              <Fact name="Developer" value={game.developer} />
              {game.publisher && <Fact name="Publisher" value={game.publisher} />}
              <Fact name="Platforms" value={game.platforms} />
            </dl>
          </div>
        </section>
        {game.screenshots.length > 0 && <Film game={game} />}
        {game.reqMin && game.reqRec && <Requirements min={game.reqMin} rec={game.reqRec} />}
        <section className="wrap game-reviews" id="review">
          <div>
            <h2 className="display" data-split="">
              Reviews
            </h2>
            <Reviews gameSlug={game.slug} title={game.title} />
          </div>
          <div className="game-write">
            <h3>Add your review</h3>
            <ReviewForm fixedGameSlug={game.slug} />
          </div>
        </section>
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

function Fact({ name, value }: { name: string; value: string }) {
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

  useLayoutEffect(() => {
    const el = ref.current;
    if (!motionOn || !el) return;
    received.current = receiveArt(
      game.slug,
      el.querySelector<HTMLElement>(".banner-art")!,
      el.querySelector<HTMLElement>(".banner-copy")!,
    );
  }, [game.slug]);

  useMotion(ref, () => {
    const fit = ref.current!.querySelector<HTMLElement>(".fit")!;
    const { chars } = SplitText.create(fit, {
      type: "words,chars",
      mask: "chars",
      charsClass: "char",
    });
    const start = received.current ? 0.35 : 0.2;
    // When the art has just grown out of a card it is already in place and must not jump.
    if (!received.current) gsap.from(".banner-art img", { scale: 1.2, duration: 1.6 });
    gsap
      .timeline({ delay: start })
      .fromTo(fit, { "--grow": 0.45 }, { "--grow": 1, duration: 1.1 }, 0)
      .from(chars, { yPercent: 150, stagger: 0.018, duration: 0.9 }, 0)
      .from(".banner-row > *", { y: 28, autoAlpha: 0, stagger: 0.07 }, 0.3)
      .from(".banner-boss", { autoAlpha: 0, y: 16 }, 0.5);
    const scrub = { trigger: ref.current, start: "top top", end: "bottom top", scrub: true };
    gsap.to(".banner-drift", { yPercent: 18, ease: "none", scrollTrigger: scrub });
    gsap.to(".banner-title", { yPercent: -30, ease: "none", scrollTrigger: scrub });
  });

  return (
    <header className="banner" ref={ref}>
      <div className="banner-art" data-banner="">
        <div className="banner-drift">
          <GameArt game={game} kind="hero" sizes="140vh" eager />
        </div>
      </div>
      <div className="wrap banner-copy">
        <h1 className="banner-title">
          <FitTitle>{game.title}</FitTitle>
        </h1>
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
    </header>
  );
}

/** Screenshots as a strip of film: swipe, scroll or use the arrows; a click opens one full size. */
function Film({ game }: { game: Game }) {
  const ref = useRef<HTMLElement>(null);
  const strip = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState<{ index: number; from: DOMRect } | null>(null);

  useMotion(ref, () => {
    gsap.matchMedia().add(DESKTOP, () => {
      gsap.from(".film-strip > li", {
        x: 260,
        stagger: 0.08,
        ease: "none",
        scrollTrigger: { trigger: ref.current, start: "top bottom", end: "top 25%", scrub: 0.6 },
      });
    });
  });

  function slide(step: number) {
    const el = strip.current;
    const item = el?.firstElementChild as HTMLElement | null | undefined;
    if (el && item) {
      el.scrollBy({ left: step * item.offsetWidth, behavior: motionOn ? "smooth" : "instant" });
    }
  }

  return (
    <section className="film" ref={ref} aria-labelledby="film-title">
      <header className="wrap split-head">
        <h2 id="film-title" className="display" data-split="">
          Screenshots
        </h2>
        <div className="film-ctl">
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
      <ul className="film-strip" ref={strip}>
        {game.screenshots.map((url, i) => (
          <li key={url}>
            <button
              type="button"
              aria-label={`Open ${game.title} screenshot ${i + 1} full size`}
              onClick={(e) => setOpen({ index: i, from: e.currentTarget.getBoundingClientRect() })}
            >
              <img
                src={url}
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

function Requirements({ min, rec }: { min: string[]; rec: string[] }) {
  return (
    <section className="wrap specs">
      <h2 className="display" data-split="">
        Can you run it
      </h2>
      <div className="specs-scroll">
        <table>
          <caption className="sr-only">System requirements (PC)</caption>
          <thead>
            <tr>
              <th scope="col">PC</th>
              <th scope="col">Minimum</th>
              <th scope="col">Recommended</th>
            </tr>
          </thead>
          <tbody>
            {compareRequirements(min, rec).map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                <td>{row.min || "–"}</td>
                <td>{row.rec || "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
