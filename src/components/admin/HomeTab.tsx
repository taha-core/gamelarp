import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { GameArt } from "@/components/GameArt";
import { GamePicker } from "@/components/GamePicker";
import { Loaded } from "@/components/admin/Loaded";
import { Toggle } from "@/components/account/Setting";
import { CATALOG, resolveGames } from "@/data/catalog";
import { useFailure } from "@/hooks/use-account";
import {
  adminApi,
  announcementsQueryOptions,
  homeQueryOptions,
  type Announcement,
  type HomeLists,
} from "@/lib/admin";
import { showDate } from "@/lib/days";
import { notify } from "@/lib/notify";
import { LINEUP } from "@/data/lineup";

const LISTS = {
  featured: { title: "Opening scene", about: "The big pictures at the top, in this order", max: 8 },
  freshDrops: { title: "Fresh drops", about: "New releases, picked by you", max: 24 },
  trending: {
    title: "Start here",
    about: "Your picks for new players. It doesn't measure what is popular",
    max: 24,
  },
} as const;
type List = keyof typeof LISTS;

const SECTIONS = [
  ["wall", "How much will it hurt"],
  ["fresh", "Fresh drops"],
  ["top", "Top 10 that hurt"],
  ["start", "Start here"],
  ["lanes", "Pick your lane"],
  ["picks", "Quick picks"],
  ["cast", "Row of characters"],
  ["spill", "Invitation to review"],
] as const;

export default function HomeTab() {
  const home = useQuery(homeQueryOptions);
  return (
    <div className="stack">
      <Loaded query={home}>{(data) => <Lists saved={data ?? {}} />}</Loaded>
      <Notices />
    </div>
  );
}

function Lists({ saved }: { saved: HomeLists }) {
  const fail = useFailure();
  const [lists, setLists] = useState<Required<HomeLists>>({
    featured: saved.featured ?? CATALOG.featured ?? LINEUP,
    freshDrops: saved.freshDrops ?? CATALOG.freshDrops,
    trending: saved.trending ?? CATALOG.trending,
    hidden: saved.hidden ?? CATALOG.hidden ?? [],
  });
  const [busy, setBusy] = useState(false);
  const set = (changes: HomeLists) => setLists((now) => ({ ...now, ...changes }));
  async function save() {
    setBusy(true);
    try {
      await adminApi.saveHome(lists);
      // The lists are read once, when the site starts.
      window.location.reload();
    } catch (err) {
      fail(err);
      setBusy(false);
    }
  }
  return (
    <>
      <section className="stack-s" aria-labelledby="sections-title">
        <h2 id="sections-title" className="quiet-head">
          Sections
        </h2>
        <div className="home-sections">
          {SECTIONS.map(([key, name]) => (
            <Toggle
              key={key}
              label={name}
              on={!lists.hidden.includes(key)}
              onChange={(on) =>
                set({
                  hidden: on ? lists.hidden.filter((one) => one !== key) : [...lists.hidden, key],
                })
              }
            />
          ))}
        </div>
      </section>
      <div className="home-lists">
        {(Object.keys(LISTS) as List[]).map((list) => (
          <Ordered
            key={list}
            {...LISTS[list]}
            slugs={lists[list]}
            onChange={(slugs) => set({ [list]: slugs })}
          />
        ))}
      </div>
      <button type="button" className="btn fit-content" disabled={busy} onClick={() => void save()}>
        Save the home page
      </button>
    </>
  );
}

function Ordered({
  title,
  about,
  max,
  slugs,
  onChange,
}: {
  title: string;
  about: string;
  max: number;
  slugs: string[];
  onChange: (slugs: string[]) => void;
}) {
  const move = (from: number, to: number) => {
    const next = [...slugs];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  };
  const games = resolveGames(slugs);
  return (
    <section className="stack-s" aria-label={title}>
      <div>
        <h2 className="quiet-head">{title}</h2>
        <p className="meta">{about}</p>
      </div>
      <ol className="ordered">
        {games.map((game, i) => (
          <li key={game.slug}>
            <GameArt game={game} kind="cover" sizes="32px" />
            <span>{game.title}</span>
            <button
              type="button"
              className="icon-btn sm"
              aria-label={`Move ${game.title} up`}
              disabled={i === 0}
              onClick={() => move(i, i - 1)}
            >
              <ArrowUp aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn sm"
              aria-label={`Move ${game.title} down`}
              disabled={i === games.length - 1}
              onClick={() => move(i, i + 1)}
            >
              <ArrowDown aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn sm"
              aria-label={`Take out ${game.title}`}
              disabled={games.length === 1}
              onClick={() => onChange(slugs.filter((slug) => slug !== game.slug))}
            >
              <X aria-hidden="true" />
            </button>
          </li>
        ))}
      </ol>
      {slugs.length < max && (
        <GamePicker
          label={`Add to ${title}`}
          exclude={slugs}
          onPick={(game) => onChange([...slugs, game.slug])}
        />
      )}
    </section>
  );
}

/** "2026-12-23T18:30" in this computer's time, as the date field wants it. */
const local = (date: Date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

function Notices() {
  const queryClient = useQueryClient();
  const fail = useFailure();
  const notices = useQuery(announcementsQueryOptions);
  const [text, setText] = useState("");
  const [link, setLink] = useState("");
  const [from, setFrom] = useState(() => local(new Date()));
  const [to, setTo] = useState(() => local(new Date(Date.now() + 7 * 86_400_000)));
  const [error, setError] = useState<string | null>(null);
  const show = (list: Announcement[]) =>
    queryClient.setQueryData(announcementsQueryOptions.queryKey, list);
  async function add(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!from || !to) {
      setError("Say when it starts and ends");
      return;
    }
    try {
      show(
        await adminApi.announce({
          text,
          link: link.trim() || null,
          startsAt: new Date(from).toISOString(),
          endsAt: new Date(to).toISOString(),
        }),
      );
      setText("");
      setLink("");
      notify.success("Scheduled");
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work.");
    }
  }
  return (
    <section className="stack-s" aria-labelledby="notices-title">
      <div>
        <h2 id="notices-title" className="quiet-head">
          Notice on every page
        </h2>
        <p className="meta">
          Shown from its start to its end when somebody opens the site. The newest one wins
        </p>
      </div>
      <Loaded query={notices}>
        {(list) => (
          <ul className="log">
            {list.map((notice) => (
              <li key={notice.id}>
                <p>
                  {notice.text}{" "}
                  <span className="meta">
                    {showDate(notice.startsAt)} to {showDate(notice.endsAt)}
                  </span>
                </p>
                <button
                  type="button"
                  className="btn sm ghost"
                  aria-label={`Remove the notice ${notice.text}`}
                  onClick={() => void adminApi.withdraw(notice.id).then(show, fail)}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </Loaded>
      <form className="form" onSubmit={(e) => void add(e)} noValidate>
        <label className="fld wide">
          <span>Text</span>
          <input maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <label className="fld wide">
          <span>Link, optional</span>
          <input
            maxLength={200}
            placeholder="/library"
            value={link}
            onChange={(e) => setLink(e.target.value)}
          />
        </label>
        <label className="fld">
          <span>Starts</span>
          <input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="fld">
          <span>Ends</span>
          <input type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        {error && (
          <div className="form-error wide" role="alert">
            {error}
          </div>
        )}
        <button type="submit" className="btn sm fit-content">
          Schedule it
        </button>
      </form>
    </section>
  );
}
