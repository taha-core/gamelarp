import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { BarChart, RankList } from "@/components/Chart";
import { Segmented } from "@/components/Segmented";
import { GENRES, getGameBySlug, getGenreLabel, type GenreSlug } from "@/data/catalog";
import { useLibrary, useSession, useShelf } from "@/hooks/use-account";
import { api } from "@/lib/api";
import { showAgo, showDay, showMinutes, today } from "@/lib/days";
import { STATUS_INFO, sessionsQueryOptions, type LibraryStatus } from "@/lib/library";
import {
  activityBars,
  calendarWeeks,
  heat,
  milestonesOf,
  minutesByDay,
  minutesOf,
  overviewOf,
  streaksOf,
  type Span,
} from "@/lib/overview";
import type { MyLibrarySearch } from "@/routes/my-library";

const SPANS: { value: Span; label: string }[] = [
  { value: "year", label: "12 months" },
  { value: "month", label: "30 days" },
  { value: "all", label: "All years" },
];

const hours = (minutes: number) => Math.round(minutes / 60).toLocaleString();
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default function OverviewTab() {
  const { data: entries = [] } = useLibrary();
  const { marks } = useShelf();
  const sessions = useQuery(sessionsQueryOptions);
  const [span, setSpan] = useState<Span>("year");
  const [genre, setGenre] = useState<GenreSlug | "">("");
  const [picked, setPicked] = useState<string | null>(null);

  if (sessions.isPending) return <div className="ghost-box" role="status" aria-label="Loading" />;
  if (sessions.isError) {
    return (
      <div className="form-error" role="alert">
        <p>{sessions.error.message}</p>
        <button type="button" className="btn sm ghost" onClick={() => void sessions.refetch()}>
          Try again
        </button>
      </div>
    );
  }
  if (entries.length === 0) {
    return (
      <div className="empty">
        <h2 className="display">No numbers yet</h2>
        <p>Add a game and log an hour. Your totals, streaks and calendar start from there</p>
        <Link
          className="btn"
          to="/library"
          search={{ genre: "all", pain: "all", sort: "featured" }}
        >
          Find a game
        </Link>
      </div>
    );
  }

  const now = today();
  const all = sessions.data;
  const overview = overviewOf(entries, marks, all);
  const days = minutesByDay(all);
  const streaks = streaksOf(days.keys(), now);
  const { passed, next } = milestonesOf(overview, streaks.longest);
  const undated = Math.max(0, overview.minutes - overview.dated);
  const bars = activityBars(
    genre
      ? minutesByDay(all.filter((s) => getGameBySlug(s.gameSlug)?.genres.includes(genre)))
      : days,
    span,
    now,
  );
  const inSpan = bars.reduce((sum, bar) => sum + bar.value, 0);
  const best = bars.reduce((a, b) => (b.value > a.value ? b : a));
  const onDay = picked ? all.filter((s) => s.playedOn === picked) : [];

  return (
    <div className="stack">
      <dl className="stats">
        <Stat
          value={overview.saved}
          name={overview.saved === 1 ? "game saved" : "games saved"}
          about="Everything in your library, planned games too"
          to={{}}
        />
        <Stat
          value={overview.owned}
          name="owned"
          about="Games you marked as owned"
          to={{ shelf: "owned" }}
        />
        <Stat
          value={overview.completion === null ? "–" : `${overview.completion}%`}
          name="finished"
          about={
            overview.started
              ? `${overview.finished} of the ${plural(overview.started, "game")} you started. Planned and wishlisted games don't count`
              : "Starts counting with the first game you play"
          }
          to={{ shelf: "finished" }}
        />
        <Stat
          value={hours(overview.minutes)}
          name="hours in total"
          about={
            undated
              ? `${hours(undated)} of them have no date, so they aren't in the charts below`
              : "All of them on a day you logged"
          }
          to={{ sort: "hours" }}
        />
        <Stat
          value={streaks.current}
          name={streaks.current === 1 ? "day in a row" : "days in a row"}
          about={
            streaks.longest
              ? `Your longest streak is ${plural(streaks.longest, "day")}. A day counts once you log time on it`
              : "A day counts once you log time on it"
          }
        />
      </dl>

      <section>
        <BarChart
          title="Time played"
          column="Time"
          bars={bars}
          show={(n) => (n ? showMinutes(n) : "Nothing")}
          scale={(n) => n / 60}
          summary={
            inSpan
              ? `${showMinutes(inSpan)} logged${genre ? ` in ${getGenreLabel(genre)} games` : ""}. The most in ${best.name}, with ${showMinutes(best.value)}. In hours`
              : "Nothing with a date here yet. Log a session from any game's dialog"
          }
        >
          <div className="graph-tools">
            <Segmented label="Time shown" options={SPANS} value={span} onChange={setSpan} />
            <select
              aria-label="Genre"
              value={genre}
              onChange={(e) => setGenre(e.target.value as GenreSlug | "")}
            >
              <option value="">Any genre</option>
              {GENRES.map((g) => (
                <option key={g.slug} value={g.slug}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
        </BarChart>
      </section>

      <section className="stack-s">
        <h2 className="quiet-head">Calendar</h2>
        <p className="meta">
          {plural(days.size, "day")} with time on them. Pick one to see what you played
        </p>
        <Calendar days={days} now={now} picked={picked} onPick={setPicked} />
        {picked && (
          <div role="status">
            <h3 className="day-title">{showDay(picked)}</h3>
            {onDay.length ? (
              <ul className="log">
                {onDay.map((s) => (
                  <li key={s.id}>
                    <b>{showMinutes(s.minutes)}</b>
                    <GameLink slug={s.gameSlug} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="meta">Nothing logged on this day</p>
            )}
          </div>
        )}
      </section>

      <div className="columns">
        <section className="stack-s">
          <h2 className="quiet-head">Most played</h2>
          {overview.mostPlayed.length ? (
            <RankList
              rows={overview.mostPlayed.map((e) => ({
                key: e.gameSlug,
                name: <GameLink slug={e.gameSlug} />,
                value: minutesOf(e),
                show: showMinutes(minutesOf(e)),
              }))}
            />
          ) : (
            <p className="meta">No hours yet</p>
          )}
        </section>
        <section className="stack-s">
          <h2 className="quiet-head">Your genres</h2>
          <RankList
            rows={overview.genres.slice(0, 5).map(({ genre: slug, value }) => ({
              key: slug,
              name: (
                <Link to="/my-library" search={{ genre: slug }}>
                  {getGenreLabel(slug)}
                </Link>
              ),
              value,
              show: overview.genresBy === "minutes" ? showMinutes(value) : plural(value, "game"),
            }))}
          />
          <p className="meta">A game counts for each of its genres</p>
        </section>
        <section className="stack-s">
          <h2 className="quiet-head">Played lately</h2>
          {overview.recent.length ? (
            <ul className="log short">
              {overview.recent.map((e) => (
                <li key={e.gameSlug}>
                  <GameLink slug={e.gameSlug} />
                  <span className="n">{showDay(e.lastPlayedOn!)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="meta">Log a session and it shows up here. Notes don&apos;t count</p>
          )}
        </section>
      </div>

      <section className="stack-s">
        <h2 className="quiet-head">Milestones</h2>
        {passed.length > 0 && <p>{passed.join(", ")}</p>}
        <ul className="goals">
          {next.map((goal) => (
            <li key={goal.label}>
              <span>{goal.label}</span>
              <span className="n">
                {goal.value} of {goal.goal}
              </span>
              <progress value={goal.value} max={goal.goal} aria-label={goal.label} />
            </li>
          ))}
        </ul>
      </section>

      <Events />
    </div>
  );
}

function Stat({
  value,
  name,
  about,
  to,
}: {
  value: string | number;
  name: string;
  about: string;
  to?: MyLibrarySearch;
}) {
  return (
    <div>
      <dd>{typeof value === "number" ? value.toLocaleString() : value}</dd>
      <dt>
        {to ? (
          <Link to="/my-library" search={to}>
            {name}
          </Link>
        ) : (
          name
        )}
        <small>{about}</small>
      </dt>
    </div>
  );
}

export function GameLink({ slug }: { slug: string }) {
  const game = getGameBySlug(slug);
  return game ? (
    <Link to="/games/$slug" params={{ slug }}>
      {game.title}
    </Link>
  ) : (
    <span>{slug}</span>
  );
}

function Calendar({
  days,
  now,
  picked,
  onPick,
}: {
  days: Map<string, number>;
  now: string;
  picked: string | null;
  onPick: (day: string) => void;
}) {
  const weeks = calendarWeeks(now);
  return (
    <div className="calendar" tabIndex={0} role="region" aria-label="The last twelve months">
      <div className="calendar-grid">
        {weeks.map((week, i) => {
          const first = week[0]!;
          const month = first.slice(0, 7) !== weeks[i - 1]?.[0]?.slice(0, 7) && i > 0;
          return (
            <div key={first} className="calendar-week">
              <span aria-hidden="true">
                {month
                  ? new Intl.DateTimeFormat(undefined, { month: "short", timeZone: "UTC" }).format(
                      new Date(`${first}T12:00:00Z`),
                    )
                  : ""}
              </span>
              {week.map((day, weekday) => {
                if (!day) return <i key={weekday} />;
                const minutes = days.get(day) ?? 0;
                const label = `${showDay(day)}: ${minutes ? showMinutes(minutes) : "nothing"}`;
                // Only days with something on them are stops for the keyboard.
                return (
                  <button
                    key={day}
                    type="button"
                    tabIndex={minutes ? 0 : -1}
                    data-heat={heat(minutes)}
                    title={label}
                    aria-label={label}
                    aria-pressed={picked === day}
                    onClick={() => onPick(day)}
                  />
                );
              })}
            </div>
          );
        })}
      </div>
      <p className="meta calendar-key">
        Less
        {[0, 1, 2, 3, 4].map((n) => (
          <i key={n} data-heat={n} aria-hidden="true" />
        ))}
        More than 4 hours
      </p>
    </div>
  );
}

interface LibraryEvent {
  id: number;
  gameSlug: string | null;
  kind: string;
  detail: string | null;
  createdAt: string;
}

const statusName = (status: string | undefined) =>
  STATUS_INFO[status as LibraryStatus]?.label ?? "another status";

function describe(event: LibraryEvent): string {
  switch (event.kind) {
    case "ADDED":
      return `Added as ${statusName(event.detail ?? undefined)}`;
    case "STATUS":
      return `Moved to ${statusName(event.detail?.split(" > ")[1])}`;
    case "REMOVED":
      return "Removed";
    case "IMPORT":
      return `Imported a file${event.detail ? `: ${event.detail}` : ""}`;
    default:
      return event.detail ?? "Changed";
  }
}

function Events() {
  const { user } = useSession();
  const events = useInfiniteQuery({
    queryKey: ["overview", "events"],
    queryFn: ({ pageParam }) =>
      api<LibraryEvent[]>(`/me/events${pageParam ? `?before=${pageParam}` : ""}`),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.length === 30 ? last.at(-1)?.id : undefined),
    enabled: user !== null,
  });
  const rows = events.data?.pages.flat() ?? [];
  if (rows.length === 0) return null;
  return (
    <section className="stack-s">
      <h2 className="quiet-head">What changed</h2>
      <ul className="log">
        {rows.map((event) => (
          <li key={event.id}>
            <span className="n">{showAgo(event.createdAt)}</span>
            <span>
              {event.gameSlug && (
                <>
                  <GameLink slug={event.gameSlug} />{" "}
                </>
              )}
              <i>{describe(event)}</i>
            </span>
          </li>
        ))}
      </ul>
      {events.hasNextPage && (
        <button
          type="button"
          className="btn sm ghost fit-content"
          disabled={events.isFetchingNextPage}
          onClick={() => void events.fetchNextPage()}
        >
          Show older
        </button>
      )}
    </section>
  );
}
