import { Link, createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Minus, Pencil, Plus, Search } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { FitTitle, GameArt, PainBar } from "@/components/GameArt";
import { LibraryControl } from "@/components/LibraryControl";
import { Page } from "@/components/Page";
import { getFloor, getGenreLabel, timeSinkHours } from "@/data/catalog";
import { useAccountCache, useLibrary, useLibraryActions, useSession } from "@/hooks/use-account";
import { ApiError } from "@/lib/api";
import { ANONYMOUS, sessionQueryOptions } from "@/lib/auth";
import {
  LIBRARY_STATUSES,
  STATUS_INFO,
  libraryQueryOptions,
  libraryStats,
  viewLibrary,
  type LibraryItem,
  type LibrarySort,
  type LibraryStatus,
  type LibraryView,
} from "@/lib/library";
import { notify } from "@/lib/notify";
import { carryArt } from "@/motion/carry-art";
import { useFlip } from "@/motion/use-flip";

const TITLE = "My Library — GameLarp";

export const Route = createFileRoute("/my-library")({
  beforeLoad: async ({ context, location }) => {
    const session = await context.queryClient
      .ensureQueryData(sessionQueryOptions)
      .catch(() => ANONYMOUS);
    if (!session.authenticated) {
      throw redirect({ to: "/login", search: { next: location.pathname } });
    }
  },
  loader: ({ context }) => {
    void context.queryClient.prefetchQuery(libraryQueryOptions);
  },
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: "Your GameLarp library." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MyLibraryPage,
});

/** The direction each sort starts in: newest, A to Z, most hours, most pain. */
const SORTS: { value: LibrarySort; label: string; descending: boolean }[] = [
  { value: "added", label: "Date added", descending: true },
  { value: "title", label: "Title", descending: false },
  { value: "year", label: "Release year", descending: true },
  { value: "hours", label: "Hours played", descending: true },
  { value: "pain", label: "Pain level", descending: true },
];

const DATE = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

function MyLibraryPage() {
  const { user } = useSession();
  const library = useLibrary();
  const actions = useLibraryActions();
  const cache = useAccountCache();
  const navigate = useNavigate();
  const [view, setView] = useState<LibraryView>({
    status: "ALL",
    query: "",
    sort: "added",
    descending: true,
  });
  const [editing, setEditing] = useState<LibraryItem | null>(null);

  // The login ran out (for example the server restarted): log in again and come back.
  const expired = library.error instanceof ApiError && library.error.status === 401;
  useEffect(() => {
    if (!expired) return;
    cache.loggedOut();
    notify.error("Your login ran out. Log in again to carry on");
    void navigate({ to: "/login", search: { next: "/my-library" }, replace: true });
  }, [expired, cache, navigate]);

  const entries = library.data ?? [];
  const stats = libraryStats(entries);
  const items = viewLibrary(entries, view);
  const list = useRef<HTMLUListElement>(null);
  const beforeChange = useFlip(list, items.map((item) => item.entry.gameSlug).join());
  const change = (changes: Partial<LibraryView>) => {
    beforeChange();
    setView((v) => ({ ...v, ...changes }));
  };
  // The spotlight is whatever is being played and was touched last.
  const spotlight = viewLibrary(entries, {
    status: "CURRENTLY_PLAYING",
    query: "",
    sort: "added",
    descending: true,
  }).sort((a, b) => b.entry.updatedAt.localeCompare(a.entry.updatedAt))[0];

  const setHours = (item: LibraryItem, hoursPlayed: number) =>
    actions.update(item.entry.gameSlug, { hoursPlayed });

  let body: ReactNode;
  if (library.isPending) {
    body = (
      <div role="status">
        <span className="sr-only">Loading your library</span>
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="ghost-box row" />
        ))}
      </div>
    );
  } else if (library.isError) {
    body = expired ? null : (
      <div className="form-error" role="alert">
        <p>{library.error.message}</p>
        <button type="button" className="btn sm ghost" onClick={() => void library.refetch()}>
          Try again
        </button>
      </div>
    );
  } else if (entries.length === 0) {
    body = (
      <div className="empty">
        <h2 className="display">Nothing here yet</h2>
        <p>Hit the plus on any game to start tracking it</p>
        <Link
          className="btn"
          to="/library"
          search={{ genre: "all", pain: "all", sort: "featured" }}
        >
          Browse the library
        </Link>
      </div>
    );
  } else {
    body = (
      <>
        <StatusBar stats={stats} value={view.status} onChange={(status) => change({ status })} />
        <div className="shelf-tools" role="search">
          <label className="field-icon">
            <Search aria-hidden="true" />
            <input
              type="search"
              placeholder="Title, studio or genre"
              aria-label="Search your library"
              value={view.query}
              onChange={(e) => change({ query: e.target.value })}
            />
          </label>
          <select
            aria-label="Sort by"
            value={view.sort}
            onChange={(e) => {
              const sort = SORTS.find((s) => s.value === e.target.value) ?? SORTS[0]!;
              change({ sort: sort.value, descending: sort.descending });
            }}
          >
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="icon-btn"
            onClick={() => change({ descending: !view.descending })}
            aria-label={
              view.descending ? "Sorted high to low. Reverse" : "Sorted low to high. Reverse"
            }
          >
            {view.descending ? (
              <ArrowDownWideNarrow aria-hidden="true" />
            ) : (
              <ArrowUpNarrowWide aria-hidden="true" />
            )}
          </button>
          <p className="meta" role="status">
            {items.length} of {entries.length}
          </p>
        </div>
        {items.length === 0 ? (
          <div className="empty small">
            <h2>No games match</h2>
            <button
              type="button"
              className="btn sm ghost"
              onClick={() => change({ status: "ALL", query: "" })}
            >
              Show all games
            </button>
          </div>
        ) : (
          <ul className="shelf" ref={list}>
            {items.map((item) => (
              <li key={item.entry.gameSlug} data-flip-id={item.entry.gameSlug}>
                <ShelfRow
                  item={item}
                  onHours={(hours) => setHours(item, hours)}
                  onEdit={() => setEditing(item)}
                />
              </li>
            ))}
          </ul>
        )}
      </>
    );
  }

  return (
    <Page className="mylib" floor={spotlight ? getFloor(spotlight.game.slug) : null}>
      <header className="wrap mylib-head">
        <h1 className="display">My library</h1>
        <dl className="tally">
          <div>
            <dd>{stats.total}</dd>
            <dt>{stats.total === 1 ? "game" : "games"}</dt>
          </div>
          <div>
            <dd>{stats.byStatus.COMPLETED}</dd>
            <dt>finished</dt>
          </div>
          <div>
            <dd>{stats.hours}</dd>
            <dt>hours</dt>
          </div>
        </dl>
        <p className="lead">{user?.username}</p>
      </header>
      {spotlight && (
        <Spotlight
          key={spotlight.entry.gameSlug}
          item={spotlight}
          onHours={(hours) => setHours(spotlight, hours)}
          onEdit={() => setEditing(spotlight)}
        />
      )}
      <section className="wrap" aria-label="Your games">
        {body}
      </section>

      {editing && (
        <EditDialog
          key={`edit-${editing.entry.gameSlug}`}
          item={editing}
          onSave={async (changes) => {
            const saved = await actions.update(editing.entry.gameSlug, changes);
            if (saved) notify.success(`Saved ${editing.game.title}`);
            return saved !== null;
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </Page>
  );
}

/** One bar split by status. Its legend is the filter. */
function StatusBar({
  stats,
  value,
  onChange,
}: {
  stats: ReturnType<typeof libraryStats>;
  value: LibraryView["status"];
  onChange: (status: LibraryView["status"]) => void;
}) {
  return (
    <div className="status">
      <div className="status-bar" aria-hidden="true">
        {LIBRARY_STATUSES.map((status) => (
          <i
            key={status}
            className={`${STATUS_INFO[status].className}${value === "ALL" || value === status ? "" : " off"}`}
            style={{ flexGrow: stats.byStatus[status] }}
          />
        ))}
      </div>
      <div className="status-keys" role="group" aria-label="Filter by status">
        <button type="button" aria-pressed={value === "ALL"} onClick={() => onChange("ALL")}>
          All
          <span className="n">{stats.total}</span>
        </button>
        {LIBRARY_STATUSES.map((status) => (
          <button
            key={status}
            type="button"
            className={STATUS_INFO[status].className}
            aria-pressed={value === status}
            onClick={() => onChange(status)}
          >
            <i aria-hidden="true" />
            {STATUS_INFO[status].label}
            <span className="n">{stats.byStatus[status]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Hours against the catalog's estimate for the game, with buttons to log one more or less. */
function Hours({ item, onHours }: { item: LibraryItem; onHours: (h: number) => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const { entry, game } = item;
  const estimate = timeSinkHours(game);
  const done = estimate ? Math.min(1, entry.hoursPlayed / estimate) : 0;
  async function log(hours: number) {
    setBusy(true);
    await onHours(hours);
    setBusy(false);
  }
  return (
    <div className="hours">
      <div className="hours-line">
        <button
          type="button"
          className="icon-btn sm"
          aria-label={`Take an hour off ${game.title}`}
          disabled={busy || entry.hoursPlayed <= 0}
          onClick={() => void log(entry.hoursPlayed - 1)}
        >
          <Minus aria-hidden="true" />
        </button>
        <p>
          <b>{entry.hoursPlayed}h</b> of {game.timeSink}
        </p>
        <button
          type="button"
          className="icon-btn sm"
          aria-label={`Log another hour of ${game.title}`}
          disabled={busy || entry.hoursPlayed >= 9999}
          onClick={() => void log(entry.hoursPlayed + 1)}
        >
          <Plus aria-hidden="true" />
        </button>
      </div>
      <i className="meter" aria-hidden="true">
        <i style={{ transform: `scaleX(${done})` }} />
      </i>
    </div>
  );
}

/** The game being played right now, across the page. */
function Spotlight({
  item,
  onHours,
  onEdit,
}: {
  item: LibraryItem;
  onHours: (h: number) => Promise<unknown>;
  onEdit: () => void;
}) {
  const { entry, game } = item;
  return (
    <section className="spot" aria-label="Now playing" data-art-holder="">
      <div className="spot-art" data-art={game.slug} data-clip="">
        <GameArt game={game} kind="hero" sizes="100vw" eager />
      </div>
      <div className="wrap spot-copy">
        <h2>
          <span className="spot-now">Now playing</span>
          <Link
            to="/games/$slug"
            params={{ slug: game.slug }}
            onClick={(e) => carryArt(e.currentTarget, game.slug)}
          >
            <FitTitle>{game.title}</FitTitle>
          </Link>
        </h2>
        <Hours item={item} onHours={onHours} />
        <div className="spot-note">
          {entry.notes ? <p>{entry.notes}</p> : <p className="meta">No notes yet</p>}
          <button type="button" className="btn sm ghost" onClick={onEdit}>
            <Pencil aria-hidden="true" />
            Hours and notes
          </button>
        </div>
      </div>
    </section>
  );
}

function ShelfRow({
  item,
  onHours,
  onEdit,
}: {
  item: LibraryItem;
  onHours: (h: number) => Promise<unknown>;
  onEdit: () => void;
}) {
  const { entry, game } = item;
  return (
    <article className="shelf-row" data-art-holder="">
      <div className="shelf-cover" data-art={game.slug}>
        <GameArt game={game} kind="cover" sizes="96px" />
      </div>
      <div className="shelf-title">
        <h3>
          <Link
            to="/games/$slug"
            params={{ slug: game.slug }}
            onClick={(e) => carryArt(e.currentTarget, game.slug)}
          >
            {game.title}
          </Link>
        </h3>
        <p className="meta">
          <span>{game.genres.map(getGenreLabel).join(", ")}</span>
          <span>Added {DATE.format(new Date(entry.addedAt))}</span>
        </p>
        <PainBar pain={game.pain} />
        {entry.notes && <p className="shelf-note">{entry.notes}</p>}
      </div>
      <Hours item={item} onHours={onHours} />
      <LibraryControl gameSlug={game.slug} title={game.title} />
      <button
        type="button"
        className="icon-btn"
        onClick={onEdit}
        aria-label={`Edit hours and notes for ${game.title}`}
      >
        <Pencil aria-hidden="true" />
      </button>
    </article>
  );
}

const HOURS_ERROR = "Hours played must be a whole number between 0 and 9999.";

function EditDialog({
  item,
  onSave,
  onClose,
}: {
  item: LibraryItem;
  onSave: (changes: {
    status: LibraryStatus;
    hoursPlayed: number;
    notes: string;
  }) => Promise<boolean>;
  onClose: () => void;
}) {
  const { entry, game } = item;
  const ref = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState<LibraryStatus>(entry.status);
  const [hours, setHours] = useState(String(entry.hoursPlayed));
  const [notes, setNotes] = useState(entry.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = useId();

  // No cleanup: an open dialog that leaves the page leaves the top layer with it. Calling
  // close() here would fire "close" again when StrictMode re-runs this effect in development.
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const hoursPlayed = Number(hours.trim());
    if (
      hours.trim() === "" ||
      !Number.isInteger(hoursPlayed) ||
      hoursPlayed < 0 ||
      hoursPlayed > 9999
    ) {
      setError(HOURS_ERROR);
      return;
    }
    setError(null);
    setBusy(true);
    const saved = await onSave({ status, hoursPlayed, notes });
    setBusy(false);
    if (saved) ref.current?.close();
  }

  return (
    <dialog ref={ref} className="sheet" aria-labelledby={`${id}-title`} onClose={onClose}>
      <h2 id={`${id}-title`}>{game.title}</h2>
      <form className="form" onSubmit={handleSubmit} noValidate>
        <label className="fld">
          <span>Status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value as LibraryStatus)}>
            {LIBRARY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_INFO[s].label}
              </option>
            ))}
          </select>
        </label>
        <label className={error ? "fld bad" : "fld"}>
          <span>Hours played</span>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={9999}
            step={1}
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            aria-invalid={error ? true : undefined}
          />
        </label>
        <label className="fld wide">
          <span>Notes</span>
          <textarea
            rows={5}
            maxLength={2000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Builds, boss grudges, where you left off"
          />
          <small className="fld-count">{notes.length} / 2000</small>
        </label>
        {error && (
          <div className="form-error wide" role="alert">
            {error}
          </div>
        )}
        <div className="wide form-end">
          <button type="submit" className="btn" disabled={busy} aria-busy={busy}>
            {busy ? "Saving" : "Save"}
          </button>
          <button type="button" className="btn ghost" onClick={() => ref.current?.close()}>
            Cancel
          </button>
        </div>
      </form>
    </dialog>
  );
}
