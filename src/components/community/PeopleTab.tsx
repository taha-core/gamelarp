import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useDeferredValue, useState, type ReactNode } from "react";
import { PlayerLine } from "@/components/community/PlayerName";
import { useSettings } from "@/hooks/use-settings";
import { usePeople, usePeopleAction } from "@/hooks/use-people";
import { communityApi, type PeopleAction, type Person, type Player } from "@/lib/community";
import { showDate } from "@/lib/days";

/** Friends, requests and everybody else the player has something to do with. */
export default function PeopleTab() {
  const people = usePeople();
  const settings = useSettings();
  if (people.isPending) return <div className="ghost-box" role="status" aria-label="Loading" />;
  if (people.isError) {
    return (
      <div className="form-error" role="alert">
        <p>{people.error.message}</p>
        <button type="button" className="btn sm ghost" onClick={() => void people.refetch()}>
          Try again
        </button>
      </div>
    );
  }
  const { friends, received, sent, following, followers, muted, blocked } = people.data;
  return (
    <div className="stack">
      <Find />
      {settings?.profileVisibility === "PRIVATE" && (
        <p className="lead">
          Your own profile is private, so nobody can find you or ask you.{" "}
          <Link className="text-link" to="/account" search={{ view: "privacy" }}>
            Change who sees it
          </Link>
        </p>
      )}
      <Group title="Asking to be friends" people={received} actions={["accept", "decline"]} />
      <Group
        title="Friends"
        people={friends}
        actions={["unfriend"]}
        since="Friends since"
        empty="Nobody yet. Being friends is for both sides: you ask, they say yes"
      />
      <Group title="You asked" people={sent} actions={["cancel"]} since="Asked on" />
      <Group
        title="Following"
        people={following}
        actions={["unfollow"]}
        empty="Following somebody shows you what they share with everyone. They don't have to agree"
      />
      <Group title="Following you" people={followers} actions={[]} />
      <Group title="Muted" people={muted} actions={["unmute"]} />
      <Group title="Blocked" people={blocked} actions={["unblock"]} />
    </div>
  );
}

const LABELS: Partial<Record<PeopleAction, string>> = {
  accept: "Accept",
  decline: "Decline",
  unfriend: "End friendship",
  cancel: "Take it back",
  unfollow: "Unfollow",
  unmute: "Unmute",
  unblock: "Unblock",
};

function Group({
  title,
  people,
  actions,
  since,
  empty,
}: {
  title: string;
  people: Person[];
  actions: PeopleAction[];
  since?: string;
  empty?: string;
}) {
  const { act, busy } = usePeopleAction();
  if (people.length === 0 && !empty) return null;
  return (
    <section className="stack-s" aria-label={title}>
      <h2 className="quiet-head">
        {title} {people.length > 0 && <span className="n">{people.length}</span>}
      </h2>
      {people.length === 0 && <p className="meta">{empty}</p>}
      <ul className="people">
        {people.map(({ player, note, since: when }) => (
          <Row
            key={player.username}
            player={player}
            detail={note ? `“${note}”` : since && `${since} ${showDate(when)}`}
          >
            {actions.map((action, i) => (
              <button
                key={action}
                type="button"
                className={action === "accept" && i === 0 ? "btn sm" : "btn sm ghost"}
                aria-label={`${LABELS[action]}: ${player.username}`}
                disabled={busy}
                onClick={() => void act(player.username, action)}
              >
                {LABELS[action]}
              </button>
            ))}
          </Row>
        ))}
      </ul>
    </section>
  );
}

function Row({
  player,
  detail,
  children,
}: {
  player: Player;
  detail?: string | undefined;
  children: ReactNode;
}) {
  return (
    <li>
      <PlayerLine player={player}>{detail}</PlayerLine>
      <div className="btns">{children}</div>
    </li>
  );
}

function Find() {
  const [text, setText] = useState("");
  const q = useDeferredValue(text.trim());
  const found = useQuery({
    queryKey: ["people-search", q.toLowerCase()],
    queryFn: ({ signal }) => communityApi.search(q, signal),
    enabled: q.length >= 2,
    staleTime: 10_000,
  });
  return (
    <section className="stack-s" aria-label="Find people">
      <label className="field-icon find-people">
        <Search aria-hidden="true" />
        <input
          type="search"
          aria-label="Find a player by name"
          placeholder="Find a player by name"
          autoComplete="off"
          maxLength={40}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      {q.length >= 2 && found.data && (
        <div role="status">
          {found.data.length === 0 ? (
            <p className="meta">Nobody by that name, or their profile is private</p>
          ) : (
            <ul className="people">
              {found.data.map((player) => (
                <Row key={player.username} player={player}>
                  <Link
                    className="btn sm ghost"
                    to="/players/$username"
                    params={{ username: player.username }}
                    aria-label={`Open the profile of ${player.username}`}
                  >
                    Open profile
                  </Link>
                </Row>
              ))}
            </ul>
          )}
        </div>
      )}
      {found.isError && <p className="form-error">{found.error.message}</p>}
    </section>
  );
}
