import { Link, createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { PosterArt } from "@/components/GameCard";
import { getGenreLabel } from "@/data/catalog";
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
    notify.error("Your login ran out. Please log in again.");
    void navigate({ to: "/login", search: { next: "/my-library" }, replace: true });
  }, [expired, cache, navigate]);

  const entries = library.data ?? [];
  const stats = libraryStats(entries);
  const items = viewLibrary(entries, view);
  const filtered = view.status !== "ALL" || view.query.trim() !== "";

  async function remove(item: LibraryItem) {
    const { entry, game } = item;
    if (!(await actions.remove(entry.gameSlug))) return;
    notify.action(`Removed ${game.title} from your library.`, "Undo", () => {
      void actions
        .add({
          gameSlug: entry.gameSlug,
          status: entry.status,
          hoursPlayed: entry.hoursPlayed,
          notes: entry.notes,
        })
        .then((restored) => restored && notify.success(`${game.title} is back in your library.`));
    });
  }

  return (
    <>
      <section className="page-head">
        <div className="wrap">
          <span className="sticker">PLAYER · {user?.username ?? "…"}</span>
          <h1 className="gl-h1">
            My <span className="hl">Library</span>
          </h1>
          <p className="lead">
            Everything you&apos;re playing, finished, parked or swearing you&apos;ll start.
          </p>
        </div>
      </section>

      <section className="gl-section">
        <div className="wrap">
          <div className="gl-stats" role="group" aria-label="Filter by status">
            <StatButton
              status="ALL"
              label="All games"
              count={stats.total}
              total={stats.total}
              view={view}
              setView={setView}
            />
            {LIBRARY_STATUSES.map((status) => (
              <StatButton
                key={status}
                status={status}
                label={STATUS_INFO[status].label}
                count={stats.byStatus[status]}
                total={stats.total}
                view={view}
                setView={setView}
              />
            ))}
            <div className="gl-stat plain st-hours">
              <b data-count={stats.hours}>{stats.hours}</b>
              <span>Hours logged</span>
            </div>
          </div>

          <div className="gl-toolbar" role="search">
            <input
              className="gl-input"
              type="search"
              placeholder="Search by title, developer or genre…"
              aria-label="Search your library"
              value={view.query}
              onChange={(e) => setView((v) => ({ ...v, query: e.target.value }))}
            />
            <label>
              Sort
              <select
                className="gl-select"
                value={view.sort}
                onChange={(e) => {
                  const sort = SORTS.find((s) => s.value === e.target.value) ?? SORTS[0]!;
                  setView((v) => ({ ...v, sort: sort.value, descending: sort.descending }));
                }}
              >
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="btn sm ghost"
              onClick={() => setView((v) => ({ ...v, descending: !v.descending }))}
              aria-label={
                view.descending ? "Sorted high to low. Reverse" : "Sorted low to high. Reverse"
              }
            >
              {view.descending ? "↓ High to low" : "↑ Low to high"}
            </button>
          </div>
          <p className="muted gl-count" aria-live="polite">
            {library.isSuccess &&
              (filtered
                ? `Showing ${items.length} of ${entries.length} games`
                : `${entries.length} ${entries.length === 1 ? "game" : "games"}`)}
          </p>

          {library.isPending ? (
            <p className="gl-loading">Loading your library…</p>
          ) : library.isError ? (
            expired ? null : (
              <div className="form-error" role="alert">
                {library.error.message}{" "}
                <button type="button" className="btn sm" onClick={() => void library.refetch()}>
                  Try again
                </button>
              </div>
            )
          ) : entries.length === 0 ? (
            <div className="gl-empty">
              <h3>Your library is empty</h3>
              <p>Open any game and pick a status to add it here.</p>
              <Link
                className="btn"
                to="/library"
                search={{ genre: "all", pain: "all", sort: "featured" }}
              >
                Browse games →
              </Link>
            </div>
          ) : items.length === 0 ? (
            <div className="gl-empty">
              <h3>No games match</h3>
              <p>Try another search or status.</p>
              <button
                type="button"
                className="btn"
                onClick={() => setView((v) => ({ ...v, status: "ALL", query: "" }))}
              >
                Show all games
              </button>
            </div>
          ) : (
            <div className="grid">
              {items.map((item) => (
                <LibraryCard
                  key={item.entry.gameSlug}
                  item={item}
                  onStatus={(status) => void actions.update(item.entry.gameSlug, { status })}
                  onEdit={() => setEditing(item)}
                  onRemove={() => void remove(item)}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      {editing && (
        <EditDialog
          key={editing.entry.gameSlug}
          item={editing}
          onSave={async (changes) => {
            const saved = await actions.update(editing.entry.gameSlug, changes);
            if (saved) notify.success(`Saved ${editing.game.title}.`);
            return saved !== null;
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function StatButton({
  status,
  label,
  count,
  total,
  view,
  setView,
}: {
  status: LibraryStatus | "ALL";
  label: string;
  count: number;
  total: number;
  view: LibraryView;
  setView: (update: (v: LibraryView) => LibraryView) => void;
}) {
  const on = view.status === status;
  const className = status === "ALL" ? "st-all" : STATUS_INFO[status].className;
  const width = total > 0 ? `${Math.round((count / total) * 100)}%` : "0%";
  return (
    <button
      type="button"
      className={`gl-stat ${className}${on ? " on" : ""}`}
      aria-pressed={on}
      onClick={() => setView((v) => ({ ...v, status }))}
    >
      <b data-count={count}>{count}</b>
      <span>
        {status !== "ALL" && `${STATUS_INFO[status].emoji} `}
        {label}
      </span>
      <i className="bar" aria-hidden="true">
        <i style={{ width }} />
      </i>
    </button>
  );
}

function LibraryCard({
  item,
  onStatus,
  onEdit,
  onRemove,
}: {
  item: LibraryItem;
  onStatus: (status: LibraryStatus) => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const { entry, game } = item;
  const info = STATUS_INFO[entry.status];
  const selectId = useId();
  return (
    <article className={`card gl-card ${info.className}`} style={{ "--i": 0 } as CSSProperties}>
      <Link className="media" to="/games/$slug" params={{ slug: game.slug }} tabIndex={-1}>
        {game.coverUrl ? (
          <img
            src={game.coverUrl}
            alt=""
            width={600}
            height={900}
            loading="lazy"
            decoding="async"
          />
        ) : (
          <PosterArt game={game} />
        )}
        <span className={`gl-badge ${info.className}`}>
          {info.emoji} {info.label}
        </span>
      </Link>
      <div className="info">
        <h3>
          <Link to="/games/$slug" params={{ slug: game.slug }}>
            {game.title}
          </Link>
        </h3>
        <div className="meta">
          {game.year} · {game.genres.map(getGenreLabel).join(", ")}
        </div>
        <div className="gl-play">
          {entry.hoursPlayed} {entry.hoursPlayed === 1 ? "hour" : "hours"} · added{" "}
          {DATE.format(new Date(entry.addedAt))}
        </div>
        {entry.notes && <p className="gl-note">{entry.notes}</p>}
        <div className="gl-act">
          <label className="sr-only" htmlFor={selectId}>
            Status of {game.title}
          </label>
          <select
            id={selectId}
            className="gl-select"
            value={entry.status}
            onChange={(e) => onStatus(e.target.value as LibraryStatus)}
          >
            {LIBRARY_STATUSES.map((status) => (
              <option key={status} value={status}>
                {STATUS_INFO[status].emoji} {STATUS_INFO[status].label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn sm ghost"
            onClick={onEdit}
            aria-label={`Edit hours and notes for ${game.title}`}
          >
            Edit
          </button>
          <button
            type="button"
            className="btn sm danger"
            onClick={onRemove}
            aria-label={`Remove ${game.title} from your library`}
          >
            Remove
          </button>
        </div>
      </div>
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
    <dialog ref={ref} className="gl-dialog" aria-labelledby={`${id}-title`} onClose={onClose}>
      <h2 id={`${id}-title`}>{game.title}</h2>
      <form onSubmit={handleSubmit} noValidate>
        <label className="fld">
          <span>Status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value as LibraryStatus)}>
            {LIBRARY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_INFO[s].emoji} {STATUS_INFO[s].label}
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
        <label className="fld">
          <span>Notes</span>
          <textarea
            rows={5}
            maxLength={2000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Builds, boss grudges, where you left off…"
          />
          <small className="muted gl-count">{notes.length} / 2000</small>
        </label>
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        <div className="row">
          <button type="button" className="btn ghost" onClick={() => ref.current?.close()}>
            Cancel
          </button>
          <span className="spacer" />
          <button type="submit" className="btn" disabled={busy} aria-busy={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
