import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Sheet } from "@/components/Sheet";
import { adminApi, igdbGameQueryOptions, igdbSearchQueryOptions, type IgdbGame } from "@/lib/admin";
import type { GameForm } from "@/lib/game-form";
import { API_ORIGIN } from "@/lib/mode";

type Field = keyof typeof LABELS;
const LABELS = {
  title: "Title",
  description: "Description",
  released: "Release date",
  developer: "Developer",
  publisher: "Publisher",
  platforms: "Platforms",
  app: "Steam number",
  addons: "Add-ons",
} as const;

const picture = (id: string) => `${API_ORIGIN}/api/admin/metadata/picture/${id}`;

/**
 * Looks a game up on IGDB and shows it next to what the form says. Only what is ticked goes into
 * the form, and only fields that are empty are ticked to begin with.
 */
export function IgdbSheet({
  form,
  onUse,
  onClose,
}: {
  form: GameForm;
  onUse: (changes: Partial<GameForm>) => void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState(form.title);
  const [query, setQuery] = useState(form.title.trim());
  const [picked, setPicked] = useState<number | null>(null);
  const hits = useQuery({ ...igdbSearchQueryOptions(query), enabled: query.length > 1 });
  const game = useQuery({ ...igdbGameQueryOptions(picked ?? 0), enabled: picked !== null });
  const error = game.error ?? hits.error;

  return (
    <Sheet title="Look it up on IGDB" className="wide" onClose={onClose}>
      {(close) => (
        <div className="stack-s">
          {picked === null && (
            <form
              className="inline-form"
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                setQuery(typed.trim());
              }}
            >
              <label className="fld">
                <span>Title</span>
                <input value={typed} maxLength={100} onChange={(e) => setTyped(e.target.value)} />
              </label>
              <button type="submit" className="btn sm">
                Search
              </button>
            </form>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error.message}
            </p>
          )}
          {(hits.isFetching || game.isFetching) && <p role="status">Asking IGDB</p>}
          {picked === null && hits.data && (
            <ul className="igdb-hits">
              {hits.data.length === 0 && <li className="meta">IGDB has nothing by that name</li>}
              {hits.data.map((hit) => (
                <li key={hit.id}>
                  <button type="button" onClick={() => setPicked(hit.id)}>
                    {hit.title}
                    <span className="meta">{hit.year ?? "No year"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {picked !== null && game.data && (
            <Compare
              found={game.data}
              form={form}
              onBack={() => setPicked(null)}
              onUse={(changes) => {
                onUse(changes);
                close();
              }}
            />
          )}
        </div>
      )}
    </Sheet>
  );
}

function Compare({
  found,
  form,
  onBack,
  onUse,
}: {
  found: IgdbGame;
  form: GameForm;
  onBack: () => void;
  onUse: (changes: Partial<GameForm>) => void;
}) {
  const theirs: Record<Field, string> = {
    title: found.title,
    description: found.description ?? "",
    released: found.released ?? "",
    developer: found.developer ?? "",
    publisher: found.publisher ?? "",
    platforms: found.platforms,
    app: found.app ?? "",
    addons: found.addons.join("\n"),
  };
  const rows = (Object.keys(LABELS) as Field[]).filter((field) => theirs[field]);
  const [take, setTake] = useState<ReadonlySet<Field>>(
    () => new Set(rows.filter((field) => !form[field].trim())),
  );
  const [cover, setCover] = useState(false);
  const [shots, setShots] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function use() {
    setBusy(true);
    setError(null);
    try {
      const changes: Partial<GameForm> = {};
      for (const field of take) changes[field] = theirs[field];
      if (take.has("released") && theirs.released) changes.year = theirs.released.slice(0, 4);
      if (cover && found.cover) {
        changes.coverUrl = (await adminApi.takePicture(found.cover, "COVER")).url;
      }
      const added: string[] = [];
      for (const id of shots) added.push((await adminApi.takePicture(id, "SHOT")).url);
      if (added.length > 0) changes.screenshots = [...form.screenshots, ...added];
      if (found.url) changes.igdb = found.url;
      onUse(changes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work.");
      setBusy(false);
    }
  }
  const flip = <T,>(set: ReadonlySet<T>, one: T) => {
    const next = new Set(set);
    if (!next.delete(one)) next.add(one);
    return next;
  };

  return (
    <>
      <p>
        Tick what should go into the form. Nothing is saved until you save the draft, and the
        game&apos;s page will name IGDB as a source.
      </p>
      <div className="table-scroll">
        <table className="data-table igdb-compare">
          <thead>
            <tr>
              <th scope="col">Take</th>
              <th scope="col">In the form</th>
              <th scope="col">On IGDB</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((field) => (
              <tr key={field}>
                <th scope="row">
                  <label className="chk">
                    <input
                      type="checkbox"
                      checked={take.has(field)}
                      disabled={form[field].trim() === theirs[field]}
                      onChange={() => setTake(flip(take, field))}
                    />
                    <span>{LABELS[field]}</span>
                  </label>
                </th>
                <td>{form[field] || <span className="meta">Empty</span>}</td>
                <td>{form[field].trim() === theirs[field] ? "The same" : theirs[field]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(found.cover || found.screenshots.length > 0) && (
        <fieldset className="igdb-pictures">
          <legend>Pictures. They are copied to this site</legend>
          {found.cover && (
            <label>
              <img src={picture(found.cover)} alt="Cover on IGDB" loading="lazy" />
              <span className="chk">
                <input type="checkbox" checked={cover} onChange={() => setCover(!cover)} />
                <span>{form.coverUrl ? "Replace the cover" : "Cover"}</span>
              </span>
            </label>
          )}
          {found.screenshots.map((id, i) => (
            <label key={id}>
              <img src={picture(id)} alt={`Picture ${i + 1} on IGDB`} loading="lazy" />
              <span className="chk">
                <input
                  type="checkbox"
                  checked={shots.has(id)}
                  onChange={() => setShots(flip(shots, id))}
                />
                <span>Screenshot</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {found.videos.length > 0 && (
        <p className="meta">
          <span>
            Videos, to look at only: this site plays Steam&apos;s.{" "}
            {found.videos.map((video, i) => (
              <span key={video.url}>
                {i > 0 && ", "}
                <a href={video.url} target="_blank" rel="noreferrer">
                  {video.name}
                </a>
              </span>
            ))}
          </span>
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-end">
        <button
          type="button"
          className="btn"
          disabled={busy || (take.size === 0 && !cover && shots.size === 0)}
          onClick={() => void use()}
        >
          {busy ? "Copying" : "Put it in the form"}
        </button>
        <button type="button" className="btn ghost" disabled={busy} onClick={onBack}>
          Another game
        </button>
      </div>
    </>
  );
}
