import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { PlayerLine } from "@/components/community/PlayerName";
import { Segmented } from "@/components/Segmented";
import { useSaveSettings } from "@/hooks/use-settings";
import { boardQueryOptions, type BoardWho, type BoardWindow } from "@/lib/achievements";
import { showDay } from "@/lib/days";

/** Points of the players who take part. */
export default function BoardTab() {
  const [window, setWindow] = useState<BoardWindow>("month");
  const [who, setWho] = useState<BoardWho>("all");
  const board = useQuery(boardQueryOptions(window, who));
  const save = useSaveSettings();
  const data = board.data;
  const takePart = async (leaderboard: boolean) => {
    if (await save({ leaderboard })) void board.refetch();
  };
  return (
    <div className="stack-s">
      <div className="btns">
        <Segmented
          label="Which days count"
          options={[
            { value: "month", label: "Last 30 days" },
            { value: "year", label: "This year" },
          ]}
          value={window}
          onChange={setWindow}
        />
        <Segmented
          label="Who is on it"
          options={[
            { value: "all", label: "Everyone" },
            { value: "friends", label: "Friends" },
          ]}
          value={who}
          onChange={setWho}
        />
      </div>
      <p className="lead">
        Points for finished games, reviews and challenges
        {data && ` since ${showDay(data.since)}`}. Hours and games without a finish date don&apos;t
        count, because nobody can check those. Players with the same points share a place.
      </p>
      {data && (
        <p className="btns">
          <button
            type="button"
            className={data.takingPart ? "btn sm ghost" : "btn sm"}
            onClick={() => void takePart(!data.takingPart)}
          >
            {data.takingPart ? "Take me off the list" : "Put me on the list"}
          </button>
          <Link className="text-link" to="/my-library" search={{ view: "achievements" }}>
            How points work
          </Link>
        </p>
      )}
      {board.isPending && <div className="ghost-box" role="status" aria-label="Loading" />}
      {board.isError && (
        <div className="form-error" role="alert">
          <p>{board.error.message}</p>
          <button type="button" className="btn sm ghost" onClick={() => void board.refetch()}>
            Try again
          </button>
        </div>
      )}
      {data && data.places.length === 0 && (
        <div className="empty small">
          <h2>Nobody on the list</h2>
          <p>Players only show up here after they choose to</p>
        </div>
      )}
      {data && data.places.length > 0 && (
        <ol className="board">
          {data.places.map((place) => (
            <li key={place.player.username} aria-current={place.me || undefined}>
              <span className="n">{place.rank}</span>
              <PlayerLine player={place.player}>Level {place.level}</PlayerLine>
              <b>{place.points.toLocaleString()}</b>
            </li>
          ))}
        </ol>
      )}
      {data?.mine && !data.places.some((place) => place.me) && (
        <p className="meta">
          You are number {data.mine.rank} with {data.mine.points.toLocaleString()} points
        </p>
      )}
    </div>
  );
}
