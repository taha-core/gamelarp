import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import { useLibrary, useLibraryActions, useLibraryEntry, useSession } from "@/hooks/use-account";
import { LIBRARY_STATUSES, STATUS_INFO, type LibraryStatus } from "@/lib/library";
import { notify } from "@/lib/notify";

const REMOVE = "__remove";

/** "Add to My Library" on a game page: a status picker, or a login link for visitors. */
export function LibraryControl({ gameSlug, title }: { gameSlug: string; title: string }) {
  const { user, ready } = useSession();
  const library = useLibrary();
  const entry = useLibraryEntry(gameSlug);
  const actions = useLibraryActions();
  const [busy, setBusy] = useState(false);
  const id = useId();

  if (!ready) return null;
  if (!user) {
    return (
      <Link className="btn ghost" to="/login" search={{ next: `/games/${gameSlug}` }}>
        ＋ Log in to track it
      </Link>
    );
  }

  async function change(value: string) {
    setBusy(true);
    if (value === REMOVE) {
      if (await actions.remove(gameSlug)) notify.success(`Removed ${title} from your library.`);
    } else if (entry) {
      const status = value as LibraryStatus;
      if (await actions.update(gameSlug, { status })) {
        notify.success(`${title}: ${STATUS_INFO[status].label}.`);
      }
    } else {
      const added = await actions.add({ gameSlug, status: value as LibraryStatus });
      if (added) notify.success(`Added ${title} to your library.`);
    }
    setBusy(false);
  }

  const info = entry ? STATUS_INFO[entry.status] : null;
  return (
    <span className="gl-libctl">
      <label className="sr-only" htmlFor={id}>
        {entry ? `Library status of ${title}` : `Add ${title} to My Library`}
      </label>
      <select
        id={id}
        className={`btn gl-libsel${info ? ` has ${info.className}` : ""}`}
        value={entry?.status ?? ""}
        disabled={busy || library.isPending}
        aria-busy={busy}
        onChange={(e) => void change(e.target.value)}
      >
        {!entry && (
          <option value="" disabled>
            ＋ Add to My Library
          </option>
        )}
        {LIBRARY_STATUSES.map((status) => (
          <option key={status} value={status}>
            {STATUS_INFO[status].emoji} {STATUS_INFO[status].label}
          </option>
        ))}
        {entry && <option value={REMOVE}>✕ Remove from library</option>}
      </select>
      {entry && (
        <Link className="gl-libctl-link" to="/my-library">
          Open My Library →
        </Link>
      )}
    </span>
  );
}
