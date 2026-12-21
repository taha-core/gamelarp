import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useRef, useState } from "react";
import { FitTitle } from "@/components/GameArt";
import { GameCard } from "@/components/GameCard";
import { Page } from "@/components/Page";
import { Segmented } from "@/components/Segmented";
import {
  GENRES,
  filterAndSortGames,
  getFloor,
  heroWebp,
  getGenreBySlug,
  getGenreFace,
  type GenreInfo,
  type SortKey,
} from "@/data/catalog";
import { gsap, useMotion } from "@/motion/core";
import { useFlip } from "@/motion/use-flip";

export const Route = createFileRoute("/genres/$genre")({
  // A fresh page for each genre (see games.$slug.tsx).
  remountDeps: ({ params }) => params,
  beforeLoad: ({ params }) => {
    const genre = getGenreBySlug(params.genre);
    if (!genre) throw notFound();
  },
  head: ({ params }) => {
    const genre = getGenreBySlug(params.genre);
    const title = genre ? `${genre.name} Games — GameLarp` : "Genre — GameLarp";
    const description = genre
      ? `${genre.lead}. Browse all ${genre.count} ${genre.name} games on GameLarp.`
      : "Browse curated games by genre on GameLarp.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
    };
  },
  component: GenrePage,
});

const SORTS: { value: SortKey; label: string }[] = [
  { value: "featured", label: "Featured" },
  { value: "az", label: "A–Z" },
  { value: "newest", label: "Newest" },
  { value: "pain", label: "Most pain" },
];

function GenrePage() {
  const { genre: genreSlug } = Route.useParams();
  const genre = getGenreBySlug(genreSlug);
  return genre ? <Genre genre={genre} /> : null;
}

/** The genre's name is a window onto one of its games: the art fills the letters and drifts. */
function Genre({ genre }: { genre: GenreInfo }) {
  const [sort, setSort] = useState<SortKey>("featured");
  const head = useRef<HTMLElement>(null);
  const grid = useRef<HTMLUListElement>(null);
  const games = filterAndSortGames({ genre: genre.slug, pain: "all", sort });
  const beforeChange = useFlip(grid, games.map((g) => g.slug).join());
  const face = getGenreFace(genre.slug);

  const at = GENRES.findIndex((g) => g.slug === genre.slug);
  const previous = GENRES[(at - 1 + GENRES.length) % GENRES.length]!;
  const next = GENRES[(at + 1) % GENRES.length]!;

  useMotion(head, () => {
    const name = ".genre-name";
    gsap.from(name, { clipPath: "inset(0% 100% 0% 0%)", duration: 1.4, ease: "expo.inOut" });
    gsap.fromTo(
      name,
      { backgroundPosition: "50% 0%" },
      {
        backgroundPosition: "50% 100%",
        ease: "none",
        scrollTrigger: { trigger: head.current, start: "top top", end: "bottom top", scrub: true },
      },
    );
  });

  return (
    <Page className="genre" floor={face ? getFloor(face.slug) : null}>
      <header className="wrap genre-head" ref={head}>
        <h1
          className="genre-name"
          style={
            face?.heroUrl
              ? {
                  backgroundImage: `linear-gradient(var(--wash), var(--wash)), url("${heroWebp(face)}")`,
                }
              : undefined
          }
        >
          <FitTitle>{genre.name}</FitTitle>
        </h1>
        <div className="genre-bar">
          <p className="lead">{genre.lead}</p>
          <p className="meta">
            {games.length} {games.length === 1 ? "game" : "games"}
          </p>
          <Segmented
            label="Sort"
            options={SORTS}
            value={sort}
            onChange={(value) => {
              beforeChange();
              setSort(value);
            }}
          />
        </div>
      </header>
      <section className="wrap" aria-label={`${genre.name} games`}>
        <ul className="grid" ref={grid} data-cards="">
          {games.map((game) => (
            <li key={game.slug} data-flip-id={game.slug}>
              <GameCard game={game} />
            </li>
          ))}
        </ul>
      </section>
      <nav className="genre-next wrap" aria-label="More genres">
        <Link to="/genres/$genre" params={{ genre: previous.slug }}>
          <ArrowLeft aria-hidden="true" />
          <span>Previous</span>
          <strong>{previous.name}</strong>
        </Link>
        <Link to="/genres/$genre" params={{ genre: next.slug }}>
          <ArrowRight aria-hidden="true" />
          <span>Next</span>
          <strong>{next.name}</strong>
        </Link>
      </nav>
    </Page>
  );
}
