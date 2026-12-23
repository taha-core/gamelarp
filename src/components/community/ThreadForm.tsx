import { useState, type FormEvent } from "react";
import { GamePicker } from "@/components/GamePicker";
import { getGameBySlug } from "@/data/catalog";
import type { ThreadInput } from "@/lib/community";

/** Starts a discussion, or changes one. */
export function ThreadForm({
  game,
  initial,
  onSend,
  onCancel,
}: {
  /** Fixed on a game's page. */
  game?: string | undefined;
  initial?: ThreadInput;
  onSend: (input: ThreadInput) => Promise<unknown>;
  onCancel: () => void;
}) {
  const [slug, setSlug] = useState(initial?.gameSlug ?? game ?? "");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [spoilers, setSpoilers] = useState(initial?.spoilers ?? false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const picked = getGameBySlug(slug);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problem = !slug
      ? "Pick a game from the list first"
      : title.trim().length < 5
        ? "Give it a title of 5 to 120 characters"
        : body.trim().length < 10
          ? "Write at least 10 characters"
          : null;
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      await onSend({ gameSlug: slug, title, body, spoilers });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save it.");
      setBusy(false);
    }
  }

  return (
    <form className="form one thread-form" onSubmit={submit} noValidate>
      {!game && !initial && (
        <div className="fld">
          <span>Which game</span>
          {picked ? (
            <button type="button" className="chip fit-content" onClick={() => setSlug("")}>
              {picked.title}
              <span className="n">Change</span>
            </button>
          ) : (
            <GamePicker label="Start typing a title" onPick={(g) => setSlug(g.slug)} />
          )}
        </div>
      )}
      <label className="fld">
        <span>Title</span>
        <input
          name="title"
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <small>Everybody sees it, so keep spoilers out of it</small>
      </label>
      <label className="fld">
        <span>What you want to say</span>
        <textarea
          name="body"
          rows={6}
          maxLength={4000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <small className="fld-count">{body.length} / 4000</small>
      </label>
      <label className="chk">
        <input type="checkbox" checked={spoilers} onChange={(e) => setSpoilers(e.target.checked)} />
        <span>It has spoilers</span>
      </label>
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      <div className="form-end">
        <button className="btn" type="submit" disabled={busy} aria-busy={busy}>
          {initial ? "Save" : "Start the discussion"}
        </button>
        <button className="btn ghost" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
