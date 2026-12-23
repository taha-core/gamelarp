import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Dices } from "lucide-react";
import { useState, type ReactNode } from "react";
import { GameArt, PainBar } from "@/components/GameArt";
import { LibraryControl } from "@/components/LibraryControl";
import { PcForm } from "@/components/library/PcForm";
import { Page } from "@/components/Page";
import { GENRES, type Game, type GenreSlug } from "@/data/catalog";
import { PLATFORMS, PLATFORM_LABELS, type Platform } from "@/data/facts";
import { useLibrary, useSession, useShelf } from "@/hooks/use-account";
import { useFeature } from "@/hooks/use-features";
import { usePc } from "@/hooks/use-pc";
import { usePicks } from "@/hooks/use-picks";
import { notify } from "@/lib/notify";
import {
  FROM,
  MOODS,
  TIMES,
  pickRandom,
  poolFor,
  suggest,
  type Answers,
  type Company,
  type From,
  type Mood,
  type Time,
} from "@/lib/picks";
import { ratingsQueryOptions } from "@/lib/ratings";
import { carryArt } from "@/motion/carry-art";

const TITLE = "What should I play next — GameLarp";
const DESCRIPTION = "Say how you feel and how long you have. Get games that fit, and why.";

const oneOf = <T extends string>(options: readonly T[], value: unknown): T | undefined =>
  options.find((option) => option === value);

type Asked = Omit<Answers, "genres">;

export const Route = createFileRoute("/next")({
  validateSearch: (search: Record<string, unknown>): Asked => ({
    mood: oneOf(
      MOODS.map((m) => m.value),
      search["mood"],
    ),
    time: oneOf(
      TIMES.map((t) => t.value),
      search["time"],
    ),
    mode: oneOf<Company>(["solo", "together"], search["mode"]),
    pain: oneOf(["chill", "mid", "hard"], search["pain"]),
    platform: oneOf(PLATFORMS, search["platform"]),
    from: oneOf<From>(["owned", "backlog", "wishlist"], search["from"]),
    replays: search["replays"] === true || undefined,
    pc: search["pc"] === true || undefined,
  }),
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
    ],
  }),
  component: NextPage,
});

function NextPage() {
  const asked = Route.useSearch();
  const navigate = useNavigate({ from: "/next" });
  const { user } = useSession();
  const library = useLibrary();
  const { marks } = useShelf();
  const shelves = useFeature("library");
  const discovery = useFeature("discovery");
  const { pc } = usePc();
  const { picks, ready, saveAnswers, feedback, reset } = usePicks();
  const { data: ratings } = useQuery({
    ...ratingsQueryOptions,
    enabled: ratingsQueryOptions.enabled === true && discovery,
  });
  const [askingPc, setAskingPc] = useState(false);
  const [drawn, setDrawn] = useState<string[]>([]);

  // Genres are remembered; the rest is in the address, so it can be shared and gone back to.
  const genres = picks.answers?.genres ?? [];
  const answers: Answers = { ...asked, genres };
  const player = {
    entries: library.data ?? [],
    marks,
    hidden: picks.hidden,
    less: picks.less,
    ratings,
    pc,
  };
  const pool = poolFor(answers, player);
  const found = suggest(answers, player);
  const random = pool.find((game) => game.slug === drawn[0]);
  const waiting = !ready || (user !== null && library.isPending);
  const known = player.entries.length > 0 || genres.length > 0;

  function ask(patch: Asked) {
    setDrawn([]);
    void navigate({
      search: (prev) => ({ ...prev, ...patch }),
      replace: true,
      resetScroll: false,
      viewTransition: false,
    });
  }

  return (
    <Page className="next">
      <header className="wrap page-head">
        <h1 className="display" data-split="">
          What should I play next
        </h1>
        <p className="lead">
          Answer as much as you like. Everything narrows it down, nothing is required
        </p>
      </header>
      <section className="wrap" aria-label="Your answers">
        <div className="ask">
          <Choice
            label="In the mood for"
            options={MOODS}
            value={asked.mood}
            onPick={(mood: Mood | undefined) => ask({ mood })}
          />
          <Choice
            label="Time you have"
            options={TIMES}
            value={asked.time}
            onPick={(time: Time | undefined) => ask({ time })}
          />
          <Choice
            label="With whom"
            options={[
              { value: "solo", label: "On my own" },
              { value: "together", label: "With others" },
            ]}
            value={asked.mode}
            onPick={(mode: Company | undefined) => ask({ mode })}
          />
          <Choice
            label="How much may it hurt"
            options={[
              { value: "chill", label: "Chill" },
              { value: "mid", label: "Mid" },
              { value: "hard", label: "Hardcore" },
            ]}
            value={asked.pain}
            onPick={(pain: Answers["pain"]) => ask({ pain })}
          />
          <fieldset>
            <legend>Genres you like{user ? "" : ", remembered on this device"}</legend>
            <div className="chips">
              {GENRES.map((g) => (
                <button
                  key={g.slug}
                  type="button"
                  className="chip"
                  aria-pressed={genres.includes(g.slug)}
                  onClick={() => {
                    const next: GenreSlug[] = genres.includes(g.slug)
                      ? genres.filter((s) => s !== g.slug)
                      : [...genres, g.slug];
                    void saveAnswers({ genres: next });
                  }}
                >
                  {g.name}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="ask-row">
            <label className="fld">
              <span>Platform</span>
              <select
                value={asked.platform ?? ""}
                onChange={(e) => ask({ platform: (e.target.value || undefined) as Platform })}
              >
                <option value="">Any platform</option>
                {PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {PLATFORM_LABELS[p]}
                  </option>
                ))}
              </select>
            </label>
            {user && shelves && (
              <label className="fld">
                <span>Pick from</span>
                <select
                  value={asked.from ?? "all"}
                  onChange={(e) => {
                    const from = e.target.value as From;
                    ask({ from: from === "all" ? undefined : from });
                  }}
                >
                  {FROM.map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {user && (
              <label className="chk">
                <input
                  type="checkbox"
                  checked={asked.replays ?? false}
                  onChange={(e) => ask({ replays: e.target.checked || undefined })}
                />
                Finished games too
              </label>
            )}
            {discovery && (
              <label className="chk">
                <input
                  type="checkbox"
                  checked={asked.pc ?? false}
                  onChange={(e) => {
                    if (e.target.checked && !pc) setAskingPc(true);
                    ask({ pc: e.target.checked || undefined });
                  }}
                />
                Only what my PC can take
              </label>
            )}
          </div>
        </div>
      </section>
      <section className="wrap" aria-label="Suggestions" aria-busy={waiting}>
        <div className="next-head">
          <p role="status">
            {waiting
              ? "Looking through your library"
              : `${pool.length} ${pool.length === 1 ? "game fits" : "games fit"}`}
          </p>
          <button
            type="button"
            className="btn"
            disabled={pool.length === 0}
            onClick={() => {
              const game = pickRandom(pool, drawn);
              if (game) setDrawn([game.slug, ...drawn]);
            }}
          >
            <Dices aria-hidden="true" />
            {random ? "Another one" : "Pick for me"}
          </button>
        </div>
        {random && (
          <div className="drawn" role="status" key={random.slug}>
            <Suggestion game={random} reason="Drawn at random from everything that fits" />
          </div>
        )}
        {!waiting && pool.length === 0 && (
          <div className="empty small">
            <h2>Nothing fits all of that</h2>
            <p>
              {asked.from
                ? "The games you picked from are few. Try all games, or take one answer back"
                : "Take one answer back and the list fills up again"}
            </p>
            <Link className="btn" to="/next" search={{}} replace>
              Start over
            </Link>
          </div>
        )}
        {!waiting && found.length > 0 && (
          <>
            {!known && (
              <p className="meta">
                These come from the catalog alone. Pick genres above
                {user ? " or finish a game" : ", or log in and track games,"} and they start to be
                about you
              </p>
            )}
            <ul className="suggestions">
              {found.map(({ game, reason }) => (
                <li key={game.slug}>
                  <Suggestion game={game} reason={reason}>
                    <button
                      type="button"
                      className="btn sm ghost"
                      onClick={async () => {
                        if (!(await feedback(game.slug, "HIDE"))) return;
                        notify.action(
                          `${game.title} won't be suggested again`,
                          "Undo",
                          () => void feedback(game.slug, "NONE"),
                        );
                      }}
                    >
                      Not this one
                    </button>
                    <button
                      type="button"
                      className="btn sm ghost"
                      aria-pressed={picks.less.includes(game.slug)}
                      onClick={() => void feedback(game.slug, "LESS")}
                    >
                      Fewer like this
                    </button>
                  </Suggestion>
                </li>
              ))}
            </ul>
          </>
        )}
        {(picks.hidden.length > 0 || picks.less.length > 0 || genres.length > 0) && (
          <p className="next-reset">
            <span className="meta">
              {[
                genres.length > 0 && `${genres.length} liked`,
                picks.hidden.length > 0 && `${picks.hidden.length} hidden`,
                picks.less.length > 0 && `${picks.less.length} to see less of`,
              ]
                .filter(Boolean)
                .join(", ")}
            </span>
            <button type="button" className="btn sm ghost" onClick={() => void reset()}>
              Forget all of this
            </button>
          </p>
        )}
      </section>
      {askingPc && (
        <PcForm
          onClose={() => {
            setAskingPc(false);
          }}
        />
      )}
    </Page>
  );
}

function Choice<T extends string>({
  label,
  options,
  value,
  onPick,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T | undefined;
  onPick: (value: T | undefined) => void;
}) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="chips">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className="chip"
            aria-pressed={option.value === value}
            onClick={() => onPick(option.value === value ? undefined : option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Suggestion({
  game,
  reason,
  children,
}: {
  game: Game;
  reason: string;
  children?: ReactNode;
}) {
  return (
    <article className="suggestion" data-art-holder="">
      <Link
        className="suggestion-art"
        to="/games/$slug"
        params={{ slug: game.slug }}
        tabIndex={-1}
        aria-hidden="true"
        onClick={(e) => carryArt(e.currentTarget, game.slug)}
      >
        <span data-art={game.slug}>
          <GameArt game={game} kind="cover" sizes="160px" />
        </span>
      </Link>
      <div>
        <h3>
          <Link to="/games/$slug" params={{ slug: game.slug }}>
            {game.title}
          </Link>
        </h3>
        <p className="why">{reason}</p>
        <p className="meta">
          <span>{game.timeSink}</span>
          <span>{game.genres.map((g) => GENRES.find((x) => x.slug === g)?.name).join(", ")}</span>
        </p>
        <PainBar pain={game.pain} />
        <div className="btns">
          <LibraryControl gameSlug={game.slug} title={game.title} />
          {children}
        </div>
      </div>
    </article>
  );
}
