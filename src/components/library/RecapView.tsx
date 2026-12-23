import { BarChart, RankList } from "@/components/Chart";
import { GameArt } from "@/components/GameArt";
import { getGameBySlug, getGenreLabel } from "@/data/catalog";
import { showDay, showMinutes } from "@/lib/days";
import { GameLink } from "@/components/library/OverviewTab";
import type { RecapParts } from "@/lib/recap";

/** A year, as its player and as visitors of a shared link see it. */
export function RecapView({ recap }: { recap: RecapParts }) {
  const { year, minutes, days, months, topGames, topGenres, finished, longest, streak } = recap;
  const top = topGames?.[0] && getGameBySlug(topGames[0].gameSlug);
  return (
    <div className="recap">
      {top && (
        <figure className="recap-top">
          <GameArt game={top} kind="hero" sizes="(max-width: 900px) 100vw, 1100px" />
          <figcaption>
            <span>Game of {year}</span>
            <b className="display">{top.title}</b>
            <span>{showMinutes(topGames![0]!.minutes)}</span>
          </figcaption>
        </figure>
      )}
      <dl className="stats">
        {minutes !== undefined && (
          <div>
            <dd>{Math.round(minutes / 60).toLocaleString()}</dd>
            <dt>hours with a date</dt>
          </div>
        )}
        {days !== undefined && (
          <div>
            <dd>{days}</dd>
            <dt>{days === 1 ? "day played" : "days played"}</dt>
          </div>
        )}
        {finished && (
          <div>
            <dd>{finished.length}</dd>
            <dt>{finished.length === 1 ? "game finished" : "games finished"}</dt>
          </div>
        )}
        {streak && (
          <div>
            <dd>{streak.days}</dd>
            <dt>
              {streak.days === 1 ? "day" : "days in a row"}
              <small>
                {streak.days === 1
                  ? showDay(streak.from)
                  : `${showDay(streak.from)} to ${showDay(streak.to)}`}
              </small>
            </dt>
          </div>
        )}
      </dl>
      {months && minutes ? (
        <BarChart
          title="Month by month"
          column="Time"
          show={(n) => (n ? showMinutes(n) : "Nothing")}
          scale={(n) => n / 60}
          summary="In hours, from sessions with a date"
          bars={months.map((value, i) => {
            const at = new Date(Date.UTC(year, i, 1));
            const name = (month: "short" | "long") =>
              new Intl.DateTimeFormat(undefined, { month, timeZone: "UTC" }).format(at);
            return { key: String(i), label: name("short"), name: name("long"), value };
          })}
        />
      ) : null}
      <div className="columns">
        {topGames && topGames.length > 0 && (
          <section className="stack-s">
            <h3 className="quiet-head">Most played</h3>
            <RankList
              rows={topGames.map((g) => ({
                key: g.gameSlug,
                name: <GameLink slug={g.gameSlug} />,
                value: g.minutes,
                show: showMinutes(g.minutes),
              }))}
            />
          </section>
        )}
        {topGenres && topGenres.length > 0 && (
          <section className="stack-s">
            <h3 className="quiet-head">Genres</h3>
            <RankList
              rows={topGenres.map((g) => ({
                key: g.genre,
                name: getGenreLabel(g.genre),
                value: g.minutes,
                show: showMinutes(g.minutes),
              }))}
            />
          </section>
        )}
        {finished && finished.length > 0 && (
          <section className="stack-s">
            <h3 className="quiet-head">Finished</h3>
            <ul className="log short">
              {finished.map((f, i) => (
                <li key={i}>
                  <span>
                    <GameLink slug={f.gameSlug} />
                    {(f.full || f.replay) && (
                      <i>{[f.full && "100%", f.replay && "Replay"].filter(Boolean).join(", ")}</i>
                    )}
                  </span>
                  <span className="n">{showDay(f.day)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {longest && (
        <p className="lead">
          Longest session: {showMinutes(longest.minutes)} of <GameLink slug={longest.gameSlug} /> on{" "}
          {showDay(longest.day)}
        </p>
      )}
    </div>
  );
}
