import { createFileRoute } from "@tanstack/react-router";
import { GAMES } from "@/data/catalog";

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
    text: "Titles that rise in word by word, sections that fade up as you scroll and cards that tilt toward your mouse. Desktop only, and switched off for anyone whose system asks for less motion.",
    tools: ["GSAP 3", "SplitText", "ScrollTrigger"],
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

function AboutPage() {
  return (
    <>
      <section className="page-head">
        <div className="wrap">
          <span className="sticker">FULL-STACK BUILD</span>
          <h1 className="gl-h1">
            About <span className="hl">GameLarp</span>
          </h1>
          <p className="lead">
            Find your next larp. Legendary worlds, tough bosses and indie gems worth losing sleep
            over.
          </p>
        </div>
      </section>

      <section className="gl-section">
        <div className="wrap">
          <div className="glass panel">
            <h3>The project</h3>
            <p>
              GameLarp started as a university project with a simple brief: build a website using
              HTML and CSS. I picked a topic I actually care about and built the hub I would use
              myself — then kept going.
            </p>
            <p style={{ marginTop: 12 }}>
              What began as static pages is now a full web app, with a React front end, a Java back
              end and a MySQL database. Reviews are saved for real, players can log in and keep
              their own library, and the pages move.
            </p>
          </div>
        </div>
      </section>

      <section className="gl-section">
        <div className="wrap">
          <h2 className="title">What you can do</h2>
          <div className="picks">
            {FEATURES.map((feature) => (
              <div key={feature.title} className="glass panel">
                <h3>{feature.title}</h3>
                <p>{feature.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="gl-section">
        <div className="wrap">
          <h2 className="title">How it&apos;s built</h2>
          <div className="picks">
            {STACK.map((part) => (
              <div key={part.title} className="glass panel">
                <h3>{part.title}</h3>
                <ul className="chips" aria-label={`${part.title} tools`}>
                  {part.tools.map((tool) => (
                    <li key={tool}>{tool}</li>
                  ))}
                </ul>
                <p>{part.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
