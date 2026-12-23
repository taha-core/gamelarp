import { useState } from "react";
import { getGameBySlug } from "@/data/catalog";
import { useBulk, useShelf } from "@/hooks/use-account";
import { LIBRARY_STATUSES, STATUS_INFO } from "@/lib/library";
import { notify } from "@/lib/notify";
import type { BulkAction, BulkResult } from "@/lib/shelf";

const games = (n: number) => `${n} ${n === 1 ? "game" : "games"}`;

/** What to do with the selected games. Says how many it is about, and which ones it failed for. */
export function BulkBar({
  picked,
  shown,
  all,
  onPick,
}: {
  picked: ReadonlySet<string>;
  shown: string[];
  all: string[];
  onPick: (picked: ReadonlySet<string>) => void;
}) {
  const { tags, collections } = useShelf();
  const { bulk } = useBulk();
  const [action, setAction] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<BulkResult["failed"]>([]);
  // A filter can hide selected games: only the ones in the results are changed.
  const chosen = all.filter((slug) => picked.has(slug));

  async function run(what: string) {
    const [kind, value] = what.split(":") as [BulkAction, string | undefined];
    setBusy(true);
    const result = await bulk(chosen, kind, value);
    setBusy(false);
    if (!result) return;
    setFailed(result.failed);
    onPick(new Set(result.failed.map((f) => f.gameSlug)));
    setAction("");
    if (kind === "REMOVE" && result.done.length) {
      notify.action(`Removed ${games(result.done.length)}`, "Undo", () => {
        void bulk(result.done, "RESTORE").then((back) => {
          if (back?.done.length) notify.success(`Brought back ${games(back.done.length)}`);
        });
      });
    } else if (result.done.length) notify.success(`Changed ${games(result.done.length)}`);
  }

  return (
    <div className="bulk" role="region" aria-label="Change the selected games">
      <p role="status">
        <b>{games(chosen.length)}</b> selected
      </p>
      <button type="button" className="btn sm ghost" onClick={() => onPick(new Set(shown))}>
        Select the {shown.length} shown
      </button>
      {all.length > shown.length && (
        <button type="button" className="btn sm ghost" onClick={() => onPick(new Set(all))}>
          Select all {all.length} results
        </button>
      )}
      {chosen.length > 0 && (
        <button type="button" className="btn sm ghost" onClick={() => onPick(new Set())}>
          Select none
        </button>
      )}
      <span className="bulk-do">
        <select
          aria-label="Change to make"
          value={action}
          onChange={(e) => setAction(e.target.value)}
        >
          <option value="">Pick a change</option>
          <optgroup label="Set the status">
            {LIBRARY_STATUSES.map((s) => (
              <option key={s} value={`STATUS:${s}`}>
                {STATUS_INFO[s].label}
              </option>
            ))}
          </optgroup>
          <optgroup label="Mark">
            <option value="FAVOURITE:true">Add to favourites</option>
            <option value="FAVOURITE:false">Take off favourites</option>
            <option value="WISHLIST:true">Add to wishlist</option>
            <option value="WISHLIST:false">Take off wishlist</option>
            <option value="OWNED:YES">I own these</option>
            <option value="OWNED:NO">I don&apos;t own these</option>
          </optgroup>
          {tags.length > 0 && (
            <optgroup label="Tag">
              {tags.map((t) => (
                <option key={t.id} value={`TAG:${t.id}`}>
                  Add {t.name}
                </option>
              ))}
              {tags.map((t) => (
                <option key={t.id} value={`UNTAG:${t.id}`}>
                  Take off {t.name}
                </option>
              ))}
            </optgroup>
          )}
          {collections.length > 0 && (
            <optgroup label="Collection">
              {collections.map((c) => (
                <option key={c.id} value={`COLLECT:${c.id}`}>
                  Add to {c.name}
                </option>
              ))}
              {collections.map((c) => (
                <option key={c.id} value={`UNCOLLECT:${c.id}`}>
                  Take out of {c.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        <button
          type="button"
          className="btn sm"
          disabled={busy || !action || chosen.length === 0}
          aria-busy={busy}
          onClick={() => void run(action)}
        >
          Change {games(chosen.length)}
        </button>
        <button
          type="button"
          className="btn sm ghost"
          disabled={busy || chosen.length === 0}
          onClick={() => void run("REMOVE")}
        >
          Remove {games(chosen.length)}
        </button>
      </span>
      {failed.length > 0 && (
        <div className="form-error" role="alert">
          <p>
            {games(failed.length)} didn&apos;t change and stay selected:{" "}
            {failed
              .slice(0, 5)
              .map((f) => `${getGameBySlug(f.gameSlug)?.title ?? f.gameSlug} (${f.message})`)
              .join(", ")}
            {failed.length > 5 && ` and ${failed.length - 5} more`}
          </p>
        </div>
      )}
    </div>
  );
}
