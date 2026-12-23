import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { GamePicker } from "@/components/GamePicker";
import { Upload } from "@/components/Upload";
import { IgdbSheet } from "@/components/admin/IgdbSheet";
import { Loaded } from "@/components/admin/Loaded";
import { TextSheet } from "@/components/admin/TextSheet";
import { GENRES, getGameBySlug, previewGame, type Game } from "@/data/catalog";
import { MODE_LABELS, type PlayMode } from "@/data/facts";
import { useFailure } from "@/hooks/use-account";
import { useFeature } from "@/hooks/use-features";
import { adminApi, gameQueryOptions, igdbQueryOptions, type OpenedGame } from "@/lib/admin";
import { API_ORIGIN } from "@/lib/mode";
import { fromForm, slugOf, toForm, type GameForm } from "@/lib/game-form";
import { notify } from "@/lib/notify";

/** Adds a game ("new") or changes one. */
export default function GameEditor({ slug }: { slug: string }) {
  const opened = useQuery({ ...gameQueryOptions(slug), enabled: slug !== "new" });
  const back = (
    <Link className="text-link" to="/admin" search={{ view: "games" }}>
      <ArrowLeft aria-hidden="true" />
      All games
    </Link>
  );
  return (
    <div className="stack-s">
      {back}
      {slug === "new" ? (
        <Editor opened={null} />
      ) : (
        <Loaded query={opened}>{(data) => <Editor key={data.slug} opened={data} />}</Loaded>
      )}
    </div>
  );
}

const ONE: Record<string, string> = {
  libraries: "library",
  "favourites and wishlists": "favourite or wishlist",
  collections: "collection",
  reviews: "review",
  discussions: "discussion",
  "partner listings": "partner listing",
  achievements: "achievement",
  "price alerts": "price alert",
};

type Dialog = "archive" | "rename" | "delete" | "igdb";

function Editor({ opened }: { opened: OpenedGame | null }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const fail = useFailure();
  const stored = opened?.draft ?? opened?.game ?? null;
  const [form, setForm] = useState<GameForm>(() => toForm(stored));
  const [slug, setSlug] = useState(opened?.slug ?? "");
  const [changed, setChanged] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const address = slug || slugOf(form.title);
  const connections = useFeature("connections");
  const igdb = useQuery({ ...igdbQueryOptions, enabled: connections }).data?.configured;

  const set = (changes: Partial<GameForm>) => {
    setForm((now) => ({ ...now, ...changes }));
    setChanged(true);
    setError(null);
  };
  const text = (name: keyof GameForm) => ({
    name,
    value: form[name] as string,
    onChange: (e: { target: { value: string } }) => set({ [name]: e.target.value }),
  });

  /** Runs a call and shows its answer. The site's own copy of the catalog is read again on reload. */
  async function run(
    call: () => Promise<OpenedGame>,
    done: string,
    { reload = false, moved = false } = {},
  ) {
    setBusy(true);
    setError(null);
    try {
      const saved = await call();
      queryClient.setQueryData(gameQueryOptions(saved.slug).queryKey, saved);
      void queryClient.invalidateQueries({ queryKey: ["admin", "games"] });
      setForm(toForm(saved.draft ?? saved.game));
      setChanged(false);
      if (saved.slug !== opened?.slug) {
        await navigate({
          to: "/admin",
          search: { view: "games", game: saved.slug },
          replace: true,
        });
      }
      if (reload) window.location.reload();
      else notify.success(done);
      return saved;
    } catch (err) {
      // A game that was just created has opened at its own address, away from this form.
      if (moved) fail(err);
      else setError(err instanceof Error ? err.message : "That didn't work.");
      return null;
    } finally {
      setBusy(false);
    }
  }
  const game = () => fromForm(form, address, stored);
  const save = () =>
    run(
      () =>
        opened
          ? adminApi.saveGame(opened.slug, opened.revision, game())
          : adminApi.createGame(address, game()),
      "Draft saved. Players don't see it yet",
    );
  async function publish() {
    const saved = changed || !opened ? await save() : opened;
    if (saved) {
      await run(() => adminApi.publish(saved.slug, saved.revision), "Published", {
        reload: true,
        moved: !opened,
      });
    }
  }
  async function upload(file: File, keep: (url: string) => void) {
    setBusy(true);
    try {
      keep((await adminApi.upload(file)).url);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  const uses = Object.entries(opened?.uses ?? {}).map(
    ([what, count]) => `${count} ${count === 1 ? (ONE[what] ?? what) : what}`,
  );
  const state = !opened
    ? "New, nobody sees it"
    : opened.state === "DRAFT"
      ? "Draft, players don't see it"
      : opened.state === "ARCHIVED"
        ? "Archived, only players who have it see it"
        : opened.draft
          ? "Published, with changes that players don't see yet"
          : "Published";

  return (
    <>
      <form
        className="stack editor"
        noValidate
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void save();
        }}
      >
        <header className="stack-s">
          <h2 className="editor-title">{form.title || "A new game"}</h2>
          <p className="meta">
            <span>{state}</span>
            {changed && <span>Not saved</span>}
            {uses.length > 0 && <span>In {uses.join(", ")}</span>}
            {opened && opened.relatedIn.length > 0 && (
              <span>Similar game of {opened.relatedIn.slice(0, 5).join(", ")}</span>
            )}
            {opened && opened.oldSlugs.length > 0 && (
              <span>
                Also opens from {opened.oldSlugs.map((old) => `/games/${old}`).join(", ")}
              </span>
            )}
          </p>
          {igdb && (
            <button
              type="button"
              className="btn sm ghost fit-content"
              onClick={() => setDialog("igdb")}
            >
              Look it up on IGDB
            </button>
          )}
        </header>

        <Part title="The game">
          <Text label="Title" {...text("title")} max={120} />
          <label className="fld">
            <span>Address</span>
            <input
              value={address}
              readOnly={opened !== null}
              maxLength={80}
              onChange={(e) => setSlug(e.target.value)}
            />
            <small>
              /games/{address || "title"}
              {opened && ", change it at the bottom"}
            </small>
          </label>
          <Text label="Tagline" {...text("tagline")} max={120} wide />
          <Area label="Description" {...text("description")} rows={6} max={3000} />
          <Text label="Release year" {...text("year")} type="number" />
          <Text label="Release date, if you know it" {...text("released")} type="date" />
          <Choices
            label="Genres"
            options={GENRES.map((genre) => [genre.slug, genre.name])}
            chosen={form.genres}
            onChange={(genres) => set({ genres })}
            about="The first one you pick is the main genre"
          />
        </Part>

        <Part title="Playing it">
          <label className="fld">
            <span>Pain level</span>
            <select {...text("pain")}>
              <option value="1">1, a nap</option>
              <option value="2">2, easy going</option>
              <option value="3">3, puts up a fight</option>
              <option value="4">4, hurts</option>
              <option value="5">5, hurts a lot</option>
            </select>
          </label>
          <Text label="Players" {...text("players")} max={80} hint="1 (co-op & PvP online)" />
          <Text label="Hours for the main game" {...text("hours")} type="number" />
          <Text label="Hours for everything" {...text("fullHours")} type="number" />
          <Choices
            label="Ways to play"
            options={Object.entries(MODE_LABELS) as [PlayMode, string][]}
            chosen={form.modes}
            onChange={(modes) => set({ modes })}
          />
          <label className="fld">
            <span>Controller on PC</span>
            <select {...text("pad")}>
              <option value="">Not known</option>
              <option value="full">Full support</option>
              <option value="some">Works in part of the game</option>
            </select>
          </label>
          <label className="chk">
            <input
              type="checkbox"
              checked={form.cross}
              onChange={(e) => set({ cross: e.target.checked })}
            />
            <span>Crossplay between platforms</span>
          </label>
        </Part>

        <Part title="Who made it and where it's sold">
          <Text label="Developer" {...text("developer")} max={120} />
          <Text label="Publisher" {...text("publisher")} max={120} />
          <Text
            label="Platforms"
            {...text("platforms")}
            max={200}
            hint="PC, PS5, Xbox Series X|S"
          />
          <Text label="Store page" {...text("officialUrl")} max={300} hint="https://" />
          <Text label="Steam number" {...text("app")} type="number" />
          <Text label="Edition the facts are about" {...text("edition")} max={120} />
          <Text label="Number of add-ons" {...text("dlc")} type="number" />
          <Area label="Names of add-ons and expansions, one a line" {...text("addons")} rows={3} />
        </Part>

        <Part title="Pictures and trailer">
          <Picture
            label="Cover, taller than wide"
            url={form.coverUrl}
            busy={busy}
            onFile={(file) => upload(file, (coverUrl) => set({ coverUrl }))}
          />
          <Picture
            label="Banner, across the whole page"
            url={form.heroUrl}
            wide
            busy={busy}
            onFile={(file) => upload(file, (heroUrl) => set({ heroUrl }))}
          />
          <div className="fld wide">
            <span>Screenshots, in this order</span>
            <ul className="shots">
              {form.screenshots.map((url, i) => (
                <li key={url}>
                  <img src={shown(url)} alt={`Screenshot ${i + 1}`} loading="lazy" />
                  <span>
                    {([-1, 1] as const).map((step) => (
                      <button
                        key={step}
                        type="button"
                        className="icon-btn sm"
                        aria-label={`Move screenshot ${i + 1} ${step < 0 ? "forward" : "back"}`}
                        disabled={!form.screenshots[i + step]}
                        onClick={() => set({ screenshots: swapped(form.screenshots, i, i + step) })}
                      >
                        {step < 0 ? (
                          <ArrowLeft aria-hidden="true" />
                        ) : (
                          <ArrowRight aria-hidden="true" />
                        )}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="icon-btn sm"
                      aria-label={`Take out screenshot ${i + 1}`}
                      onClick={() =>
                        set({ screenshots: form.screenshots.filter((other) => other !== url) })
                      }
                    >
                      <X aria-hidden="true" />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
            <Upload
              label="Add a screenshot"
              busy={busy}
              onFile={(file) =>
                upload(file, (url) =>
                  setForm((now) => ({ ...now, screenshots: [...now.screenshots, url] })),
                ).then(() => setChanged(true))
              }
            />
          </div>
          <Text label="Name of the trailer" {...text("trailerName")} max={160} />
          <Text
            label="Steam's stream of it"
            {...text("trailerUrl")}
            max={400}
            hint="https://video.akamai.steamstatic.com/….m3u8"
          />
        </Part>

        <Part title="PC requirements">
          <Area label="Minimum, one a line" {...text("reqMin")} rows={6} half />
          <Area label="Recommended, one a line" {...text("reqRec")} rows={6} half />
        </Part>

        <Part title="Finding it">
          <Area label="Other names people search for, one a line" {...text("aliases")} rows={3} />
          <div className="fld wide">
            <span>Similar games</span>
            <div className="chips">
              {form.related.map((other) => (
                <button
                  key={other}
                  type="button"
                  className="chip"
                  onClick={() => set({ related: form.related.filter((one) => one !== other) })}
                >
                  {getGameBySlug(other)?.title ?? other}
                  <X aria-hidden="true" />
                  <span className="sr-only">, take out</span>
                </button>
              ))}
            </div>
            {form.related.length < 12 && (
              <GamePicker
                label="Add a similar game"
                exclude={[...form.related, address]}
                onPick={(other) => set({ related: [...form.related, other.slug] })}
              />
            )}
          </div>
        </Part>

        <div className="editor-end">
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          <div className="btns">
            <button type="button" className="btn" disabled={busy} onClick={() => void publish()}>
              {opened?.state === "ARCHIVED" ? "Publish and restore" : "Publish"}
            </button>
            <button type="submit" className="btn ghost" disabled={busy}>
              Save draft
            </button>
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                previewGame(game() as Game);
                void navigate({ to: "/games/$slug", params: { slug: address } });
              }}
              disabled={!address || changed || !opened}
              title={changed || !opened ? "Save the draft first" : undefined}
            >
              Preview
            </button>
            {opened?.draft && opened.state !== "DRAFT" && (
              <button
                type="button"
                className="btn ghost"
                disabled={busy}
                onClick={() =>
                  void run(() => adminApi.discard(opened.slug, opened.revision), "Changes dropped")
                }
              >
                Drop the changes
              </button>
            )}
          </div>
        </div>

        {opened && (
          <Part title="Bigger changes">
            <div className="btns wide">
              {opened.state === "ARCHIVED" ? (
                <button
                  type="button"
                  className="btn sm ghost"
                  disabled={busy}
                  onClick={() =>
                    void run(() => adminApi.restoreGame(opened.slug), "Restored", { reload: true })
                  }
                >
                  Restore it
                </button>
              ) : (
                <button
                  type="button"
                  className="btn sm danger"
                  onClick={() => setDialog("archive")}
                >
                  Archive it
                </button>
              )}
              <button type="button" className="btn sm ghost" onClick={() => setDialog("rename")}>
                Change its address
              </button>
              {!opened.bundled && opened.state !== "PUBLISHED" && (
                <button type="button" className="btn sm danger" onClick={() => setDialog("delete")}>
                  Delete it for good
                </button>
              )}
            </div>
          </Part>
        )}
      </form>
      {/* Outside the form: a form inside another one would send the outer one. */}
      {dialog === "igdb" && <IgdbSheet form={form} onUse={set} onClose={() => setDialog(null)} />}
      {opened && dialog && dialog !== "igdb" && (
        <Dialogs
          dialog={dialog}
          opened={opened}
          uses={uses}
          onDone={(next) => {
            if (next) void queryClient.setQueryData(gameQueryOptions(next.slug).queryKey, next);
            window.location.assign(
              `/admin?view=games${next ? `&game=${encodeURIComponent(next.slug)}` : ""}`,
            );
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}

function Dialogs({
  dialog,
  opened,
  uses,
  onDone,
  onClose,
}: {
  dialog: Exclude<Dialog, "igdb">;
  opened: OpenedGame;
  uses: string[];
  onDone: (next: OpenedGame | null) => void;
  onClose: () => void;
}) {
  const used =
    uses.length > 0 ? `It is in ${uses.join(", ")}, and all of that stays.` : "No player has it.";
  if (dialog === "archive") {
    return (
      <TextSheet
        title="Archive this game"
        label="Reason, for the log"
        action="Archive it"
        danger
        onText={(reason) => adminApi.archive(opened.slug, reason).then(onDone)}
        onClose={onClose}
      >
        <p>
          It leaves every list and search. {used} Its page still opens from old links, and you can
          restore it.
        </p>
      </TextSheet>
    );
  }
  if (dialog === "rename") {
    return (
      <TextSheet
        title="Change its address"
        label="New address, after /games/"
        action="Change it"
        onText={(to) => adminApi.rename(opened.slug, to).then(onDone)}
        onClose={onClose}
      >
        <p>
          /games/{opened.slug} will lead to the new address from then on. {used}
        </p>
      </TextSheet>
    );
  }
  return (
    <TextSheet
      title="Delete this game for good"
      label={`Type ${opened.slug} to confirm`}
      action="Delete it"
      danger
      onText={(typed) => adminApi.deleteGame(opened.slug, typed).then(() => onDone(null))}
      onClose={onClose}
    >
      <p>This can&apos;t be undone. It only works while no player and no other game uses it.</p>
    </TextSheet>
  );
}

const swapped = (list: string[], a: number, b: number) =>
  list.map((item, i) => (i === a ? list[b]! : i === b ? list[a]! : item));

/** Uploads are stored without the server's address. */
const shown = (url: string) => (url.startsWith("/media/") ? API_ORIGIN + url : url);

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="form">
      <legend>{title}</legend>
      {children}
    </fieldset>
  );
}

interface FieldProps {
  label: string;
  name: string;
  value: string;
  onChange: (e: { target: { value: string } }) => void;
}

function Text({
  label,
  max,
  hint,
  wide,
  type = "text",
  ...field
}: FieldProps & {
  max?: number;
  hint?: string;
  wide?: boolean;
  type?: "text" | "number" | "date";
}) {
  return (
    <label className={wide ? "fld wide" : "fld"}>
      <span>{label}</span>
      <input type={type} maxLength={max} placeholder={hint} {...field} />
    </label>
  );
}

function Area({
  label,
  rows,
  max,
  half,
  ...field
}: FieldProps & { rows: number; max?: number; half?: boolean }) {
  return (
    <label className={half ? "fld" : "fld wide"}>
      <span>{label}</span>
      <textarea rows={rows} maxLength={max} {...field} />
    </label>
  );
}

function Choices<T extends string>({
  label,
  options,
  chosen,
  onChange,
  about,
}: {
  label: string;
  options: [T, string][];
  chosen: T[];
  onChange: (chosen: T[]) => void;
  about?: string;
}) {
  return (
    <div className="fld wide" role="group" aria-label={label}>
      <span>{label}</span>
      <div className="chips">
        {options.map(([value, name]) => {
          const at = chosen.indexOf(value);
          return (
            <button
              key={value}
              type="button"
              className="chip"
              aria-pressed={at >= 0}
              onClick={() =>
                onChange(at >= 0 ? chosen.filter((one) => one !== value) : [...chosen, value])
              }
            >
              {name}
            </button>
          );
        })}
      </div>
      {about && <small>{about}</small>}
    </div>
  );
}

function Picture({
  label,
  url,
  wide,
  busy,
  onFile,
}: {
  label: string;
  url: string;
  wide?: boolean;
  busy: boolean;
  onFile: (file: File) => Promise<unknown>;
}) {
  return (
    <div className="fld">
      <span>{label}</span>
      {url && <img className={wide ? "pic wide-pic" : "pic"} src={shown(url)} alt="" />}
      <Upload label={url ? "Replace it" : "Add it"} busy={busy} onFile={onFile} />
    </div>
  );
}
