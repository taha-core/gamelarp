import { createFileRoute } from "@tanstack/react-router";
import { GameArt } from "@/components/GameArt";
import { Page } from "@/components/Page";
import { GAMES, GENRES, TOTAL_SCREENSHOTS, resolveGames } from "@/data/catalog";

const TITLE = "About — GameLarp";
const DESCRIPTION =
  "Find your next larp: 60 legendary worlds, tough bosses and indie gems worth losing sleep over. Built with React, Spring Boot and MySQL.";

export const Route = createFileRoute("/about")({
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
  component: AboutPage,
});

const FEATURES = [
  {
    title: `${GAMES.length} games`,
    text: "From Souls-likes to cozy farms, every title has real info, a pain level and a time-sink estimate.",
  },
  {
    title: "Real art",
    text: "Every game ships with official cover art, a spotlight hero banner and a screenshot gallery you can zoom full screen.",
  },
  {
    title: "Live reviews",
    text: "Filter by genre or pain level, sort in a click, and drop honest spoiler-tagged reviews that publish straight to each game page.",
  },
  {
    title: "Your own library",
    text: "Create a free account and track every game you're playing, finished, parked or dropped, with hours and notes.",
  },
];

const STACK = [
  {
    title: "Front end",
    text: "The pages you see. It's a single-page app, so moving between pages is instant, with no full reloads.",
    tools: ["React 19", "TypeScript", "TanStack Router", "React Query", "Tailwind CSS", "Vite"],
  },
  {
    title: "Animations",
    text: "Titles that stretch to fit, card art that grows into the game page, and page colours sampled from each game's own artwork. Switched off for anyone whose system asks for less motion, with a switch in the footer.",
    tools: ["GSAP 3", "ScrollTrigger", "SplitText", "Flip", "View Transitions"],
  },
  {
    title: "Back end",
    text: "A Java server that hosts the site and its API: reviews, contact messages, logins and every player's library. Passwords are stored only as bcrypt hashes, and every change is protected against cross-site forgery.",
    tools: ["Java 21", "Spring Boot", "Spring Security", "Spring Data JPA"],
  },
  {
    title: "Database",
    text: "Accounts, libraries, reviews and messages are saved in MySQL, and the tables enforce the same rules the forms check.",
    tools: ["MySQL 8.4"],
  },
];

const COLLAGE = resolveGames(["red-dead-redemption-2", "hollow-knight", "ghost-of-tsushima"]);

function AboutPage() {
  return (
    <Page className="about">
      <header className="wrap about-head">
        <h1 className="display" data-split="">
          Worth losing sleep over
        </h1>
        <p className="lead">
          Legendary worlds, tough bosses and indie gems, in one place to find your next larp
        </p>
        <div className="about-art" aria-hidden="true">
          {COLLAGE.map((game, i) => (
            <div key={game.slug} data-drift={[-6, 10, -14][i]}>
              <div data-clip="">
                <GameArt game={game} kind={i === 1 ? "cover" : "shot"} sizes="50vw" eager />
              </div>
            </div>
          ))}
        </div>
      </header>

      <section className="wrap about-story">
        <h2 className="about-label">The project</h2>
        <div>
          <p className="about-big" data-split="">
            GameLarp started as a university project with a simple brief: build a website using HTML
            and CSS. I picked a topic I actually care about and built the hub I would use myself,
            then kept going.
          </p>
          <p>
            What began as static pages is now a full web app, with a React front end, a Java back
            end and a MySQL database. Reviews are saved for real, players can log in and keep their
            own library, and the pages move.
          </p>
          <dl className="tally">
            <div>
              <dd data-count={GAMES.length}>{GAMES.length}</dd>
              <dt>games</dt>
            </div>
            <div>
              <dd data-count={GENRES.length}>{GENRES.length}</dd>
              <dt>genres</dt>
            </div>
            <div>
              <dd data-count={TOTAL_SCREENSHOTS}>{TOTAL_SCREENSHOTS}</dd>
              <dt>screenshots</dt>
            </div>
          </dl>
        </div>
      </section>

      <section className="wrap about-story">
        <h2 className="about-label">What you can do</h2>
        <ul className="about-list" data-rise="">
          {FEATURES.map((feature) => (
            <li key={feature.title}>
              <h3>{feature.title}</h3>
              <p>{feature.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="wrap about-story">
        <h2 className="about-label">How it&apos;s built</h2>
        <ul className="about-list" data-rise="">
          {STACK.map((part) => (
            <li key={part.title}>
              <h3>{part.title}</h3>
              <div>
                <p>{part.text}</p>
                <ul className="badges" aria-label={`${part.title} tools`}>
                  {part.tools.map((tool) => (
                    <li key={tool}>{tool}</li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </Page>
  );
}
