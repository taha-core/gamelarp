import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { BadgeMark } from "@/components/BadgeMark";
import { getGameBySlug } from "@/data/catalog";
import { useFailure } from "@/hooks/use-account";
import { useFeature } from "@/hooks/use-features";
import {
  achievementsApi,
  badgesQueryOptions,
  pointsQueryOptions,
  type BadgeInfo,
  type Challenge,
  type Points,
} from "@/lib/achievements";
import { showDate, showDay } from "@/lib/days";

/** Level, this month's challenges and every badge there is. */
export default function AchievementsTab() {
  const mine = useQuery(pointsQueryOptions);
  const badges = useQuery(badgesQueryOptions);
  const community = useFeature("community");
  if (mine.isPending || badges.isPending) {
    return <div className="ghost-box" role="status" aria-label="Loading" />;
  }
  if (mine.isError || badges.isError) {
    return (
      <div className="form-error" role="alert">
        <p>{(mine.error ?? badges.error)?.message}</p>
        <button
          type="button"
          className="btn sm ghost"
          onClick={() => {
            void mine.refetch();
            void badges.refetch();
          }}
        >
          Try again
        </button>
      </div>
    );
  }
  const { points, level, levelFrom, levelNext, recent, challenges, challengesEnd } = mine.data;
  const earned = mine.data.badges.filter((badge) => badge.earnedAt).length;
  const players = badges.data[0]?.players;
  return (
    <div className="stack">
      <section className="level" aria-labelledby="level-title">
        <h2 id="level-title">Level {level}</h2>
        <div>
          <p>
            {points.toLocaleString()} points, {(levelNext - points).toLocaleString()} to level{" "}
            {level + 1}
          </p>
          <progress
            className="bar"
            value={points - levelFrom}
            max={levelNext - levelFrom}
            aria-label={`On the way to level ${level + 1}`}
          />
          <p className="meta">
            <a className="text-link" href="#how-points-work">
              How points work
            </a>
            {community && (
              <Link className="text-link" to="/community" search={{ view: "board" }}>
                Leaderboard
              </Link>
            )}
          </p>
        </div>
      </section>

      <section className="stack-s" aria-labelledby="challenges-title">
        <h2 id="challenges-title" className="quiet-head">
          This month&apos;s challenges
        </h2>
        <p className="meta">
          Until {showDay(challengesEnd)}. Join first, only what you finish from that day on counts
        </p>
        <ul className="challenges">
          {challenges.map((challenge) => (
            <ChallengeRow key={challenge.key} challenge={challenge} />
          ))}
        </ul>
      </section>

      <section className="stack-s" aria-labelledby="badges-title">
        <h2 id="badges-title" className="quiet-head">
          Badges{" "}
          <span className="n">
            {earned} of {badges.data.length}
          </span>
        </h2>
        {players && (
          <p className="meta">
            The percentages are among the {players.toLocaleString()} players who finished at least
            one game here
          </p>
        )}
        <ul className="badge-wall">
          {badges.data.map((badge) => (
            <BadgeRow
              key={badge.key}
              badge={badge}
              mine={mine.data.badges.find((b) => b.key === badge.key)}
            />
          ))}
        </ul>
        {community && earned > 0 && (
          <Link className="text-link" to="/account" search={{ view: "profile" }}>
            Pick a title and which badges come first on your profile
          </Link>
        )}
      </section>

      {recent.length > 0 && (
        <section className="stack-s" aria-labelledby="recent-title">
          <h2 id="recent-title" className="quiet-head">
            Latest points
          </h2>
          <ul className="points">
            {recent.map((event) => (
              <li key={event.eventKey}>
                <span>{said(event.eventKey, badges.data)}</span>
                <span className="meta">
                  {event.happenedOn ? showDay(event.happenedOn) : "Date unknown"}
                </span>
                <span className="n">+{event.points}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="stack-s how" id="how-points-work" aria-labelledby="how-title">
        <h2 id="how-title" className="quiet-head">
          How points work
        </h2>
        <dl>
          <Rule points="100" what="The first time you finish a game, up to 3 games a day" />
          <Rule points="50" what="Doing everything there is in a game you finished" />
          <Rule points="25" what="Finishing a game a second time, once per game" />
          <Rule points="20" what="A review from your account of a game you played, up to 2 a day" />
          <Rule points="50" what="Every badge" />
          <Rule points="75" what="Every challenge you beat" />
        </dl>
        <p>
          Level 2 takes 100 points, and each level after it takes 100 more than the one before.
          Hours never earn points, because nobody can check them. Points follow your library: take a
          finished game back and its points go too, finish it again and they return.
        </p>
      </section>
    </div>
  );
}

function Rule({ points, what }: { points: string; what: string }) {
  return (
    <div>
      <dt>{what}</dt>
      <dd>{points}</dd>
    </div>
  );
}

function ChallengeRow({ challenge }: { challenge: Challenge }) {
  const queryClient = useQueryClient();
  const fail = useFailure();
  const [busy, setBusy] = useState(false);
  const { key, name, text, joined, progress, goal, beaten } = challenge;
  async function change(call: (key: string) => Promise<Points>) {
    setBusy(true);
    try {
      queryClient.setQueryData(pointsQueryOptions.queryKey, await call(key));
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <li>
      <div>
        <h3>{name}</h3>
        <p>{text}</p>
      </div>
      {joined && <progress className="bar" value={progress} max={goal} aria-label={name} />}
      {beaten ? (
        <p className="meta">Beaten</p>
      ) : (
        <button
          type="button"
          className="btn sm ghost"
          disabled={busy}
          aria-label={joined ? `Give up on ${name}` : `Join ${name}`}
          onClick={() => void change(joined ? achievementsApi.leave : achievementsApi.join)}
        >
          {joined ? "Give up" : "Join"}
        </button>
      )}
    </li>
  );
}

function BadgeRow({
  badge,
  mine,
}: {
  badge: BadgeInfo;
  mine: Points["badges"][number] | undefined;
}) {
  const at = mine?.earnedAt ?? null;
  return (
    <li>
      <BadgeMark badge={badge.key} earned={at !== null} />
      <div>
        <h3>{badge.name}</h3>
        <p>{badge.text}</p>
        <p className="meta">
          {at ? (
            <span>Earned {showDate(at)}</span>
          ) : (
            <span>
              {mine?.progress ?? 0} of {mine?.goal ?? 1}
            </span>
          )}
          {badge.title && <span>Title: {badge.title}</span>}
          {badge.share !== null && <span>{share(badge.share)} have it</span>}
        </p>
      </div>
    </li>
  );
}

const share = (part: number) =>
  part > 0 && part < 0.01 ? "Under 1%" : `${Math.round(part * 100)}%`;

/** "finish:hades" in words. */
export function said(eventKey: string, badges: BadgeInfo[]) {
  const at = eventKey.indexOf(":");
  const kind = eventKey.slice(0, at);
  const what = eventKey.slice(at + 1);
  const title = getGameBySlug(what)?.title ?? what;
  switch (kind) {
    case "finish":
      return `Finished ${title}`;
    case "full":
      return `Did everything in ${title}`;
    case "replay":
      return `Finished ${title} again`;
    case "review":
      return `Reviewed ${title}`;
    case "badge":
      return `Badge: ${badges.find((badge) => badge.key === what)?.name ?? what}`;
    default:
      return "Beat a challenge";
  }
}
