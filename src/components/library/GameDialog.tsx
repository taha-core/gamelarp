import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Pencil, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Sheet } from "@/components/Sheet";
import type { Game } from "@/data/catalog";
import {
  useBulk,
  useFailure,
  useLibraryActions,
  useLibraryEntry,
  useMark,
  useShelf,
  useShelfChange,
} from "@/hooks/use-account";
import { useFeature } from "@/hooks/use-features";
import {
  achievementsApi,
  gameAchievementsQueryOptions,
  type GameAchievement,
} from "@/lib/achievements";
import { PROVIDER_LABELS } from "@/lib/connections";
import { showAgo, showDay, showMinutes, today } from "@/lib/days";
import {
  CHOICE_INFO,
  changesFor,
  choiceOf,
  choicesFor,
  completedRuns,
  deleteSession,
  saveSession,
  sessionsQueryOptions,
  updateRun,
  type LibraryChoice,
  type LibraryEntry,
  type Run,
  type Session,
  type TimeSource,
} from "@/lib/library";
import { notify } from "@/lib/notify";
import { shelfApi, type Owned } from "@/lib/shelf";

const HOURS_ERROR = "Hours played must be a whole number between 0 and 9999.";

/** Everything a player keeps about one game. Opened from any library menu. */
export function GameDialog({ game, onClose }: { game: Game; onClose: () => void }) {
  const entry = useLibraryEntry(game.slug);
  const more = useFeature("library");
  const history = useFeature("history");
  const awards = useFeature("achievements");
  return (
    <Sheet title={game.title} onClose={onClose} className="game-sheet">
      {(close) => (
        <>
          {entry && <ProgressForm entry={entry} game={game} close={close} />}
          {entry && history && <History entry={entry} game={game} />}
          {entry && awards && <Achievements game={game} />}
          {more && <Marks game={game} />}
          {more && <Tags game={game} />}
          {more && <InCollections game={game} />}
          {!entry && (
            <div className="form-end">
              <button type="button" className="btn" onClick={close}>
                Done
              </button>
            </div>
          )}
        </>
      )}
    </Sheet>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="block">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function ProgressForm({
  entry,
  game,
  close,
}: {
  entry: LibraryEntry;
  game: Game;
  close: () => void;
}) {
  const actions = useLibraryActions();
  const more = useFeature("library");
  const [choice, setChoice] = useState<LibraryChoice>(choiceOf(entry));
  const [hours, setHours] = useState(String(entry.hoursPlayed));
  const [notes, setNotes] = useState(entry.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const hoursPlayed = Number(hours.trim());
    if (!hours.trim() || !Number.isInteger(hoursPlayed) || hoursPlayed < 0 || hoursPlayed > 9999) {
      setError(HOURS_ERROR);
      return;
    }
    setError(null);
    setBusy(true);
    const saved = await actions.update(game.slug, {
      ...(choice === choiceOf(entry) ? {} : changesFor(choice)),
      ...(hoursPlayed === entry.hoursPlayed ? {} : { hoursPlayed }),
      notes,
    });
    setBusy(false);
    if (!saved) return;
    notify.success(`Saved ${game.title}`);
    close();
  }

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      <label className="fld">
        <span>Status</span>
        <select value={choice} onChange={(e) => setChoice(e.target.value as LibraryChoice)}>
          {choicesFor(entry, more).map((c) => (
            <option key={c} value={c}>
              {CHOICE_INFO[c].label}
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
      {entry.providerMinutes != null && <TimeChoice entry={entry} game={game} />}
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
        <button type="button" className="btn ghost" onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Whose hours count, for a game a connected account also reports. */
function TimeChoice({ entry, game }: { entry: LibraryEntry; game: Game }) {
  const actions = useLibraryActions();
  const name = PROVIDER_LABELS[entry.provider ?? ""] ?? "Your account";
  const own = showMinutes((entry.minutesPlayed ?? 0) || entry.hoursPlayed * 60);
  const theirs = showMinutes(entry.providerMinutes ?? 0);
  return (
    <fieldset className="fld wide">
      <legend>Whose hours count</legend>
      {entry.timeConflict && (
        <small>
          You have {own}, {name} says {theirs}. Pick one
        </small>
      )}
      <select
        aria-label="Whose hours count"
        value={entry.timeSource}
        onChange={(e) =>
          void actions.update(game.slug, { timeSource: e.target.value as TimeSource })
        }
      >
        <option value="MANUAL">Mine</option>
        <option value="PROVIDER">
          {name} ({theirs})
        </option>
        <option value="BOTH">Both added up, I play on two platforms</option>
      </select>
      {entry.providerSyncedAt && (
        <small>
          {name} last answered {showAgo(entry.providerSyncedAt)}
        </small>
      )}
    </fieldset>
  );
}

/** Dated sessions and completions, each of which can be corrected. */
function History({ entry, game }: { entry: LibraryEntry; game: Game }) {
  const { save } = useLibraryActions();
  const { data = [] } = useQuery(sessionsQueryOptions);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const sessions = data.filter((s) => s.gameSlug === game.slug);
  const runs = completedRuns(entry);
  const undated = entry.undatedMinutes ?? 0;

  return (
    <Block title="History">
      <ul className="log">
        {runs.map((run) => (
          <RunRow key={run.id} run={run} game={game} />
        ))}
        {sessions.map((session) =>
          editing === session.id ? (
            <li key={session.id}>
              <SessionForm game={game} session={session} onDone={() => setEditing(null)} />
            </li>
          ) : (
            <li key={session.id}>
              <b>{showDay(session.playedOn)}</b>
              <span>
                {showMinutes(session.minutes)}
                {session.note && <i>{session.note}</i>}
              </span>
              <button
                type="button"
                className="icon-btn sm"
                aria-label={`Change the session on ${showDay(session.playedOn)}`}
                onClick={() => setEditing(session.id)}
              >
                <Pencil aria-hidden="true" />
              </button>
              <button
                type="button"
                className="icon-btn sm"
                aria-label={`Delete the session on ${showDay(session.playedOn)}`}
                onClick={() => void save(deleteSession(game.slug, session.id))}
              >
                <Trash2 aria-hidden="true" />
              </button>
            </li>
          ),
        )}
        {undated > 0 && (
          <li>
            <b>No date</b>
            <span>{showMinutes(undated)} from before, or typed in as a total</span>
          </li>
        )}
      </ul>
      {editing === "new" ? (
        <SessionForm game={game} onDone={() => setEditing(null)} />
      ) : (
        <button type="button" className="btn sm ghost" onClick={() => setEditing("new")}>
          <Plus aria-hidden="true" />
          Log a session
        </button>
      )}
    </Block>
  );
}

function RunRow({ run, game }: { run: Run; game: Game }) {
  const { save } = useLibraryActions();
  const change = (kind: "MAIN" | "FULL", completedOn: string | null) =>
    void save(updateRun(game.slug, run.id, { kind, completedOn }));
  const kind = run.kind ?? "MAIN";
  return (
    <li className="log-run">
      <b>{run.run === 1 ? "First run" : `Replay ${run.run - 1}`}</b>
      <select
        aria-label={`What you finished in run ${run.run}`}
        value={kind}
        onChange={(e) => change(e.target.value as "MAIN" | "FULL", run.completedOn)}
      >
        <option value="MAIN">Main game finished</option>
        <option value="FULL">Everything done, 100%</option>
      </select>
      <input
        type="date"
        aria-label={`When you finished run ${run.run}. Empty if you don't know`}
        max={today()}
        defaultValue={run.completedOn ?? ""}
        onBlur={(e) => {
          const day = e.target.value || null;
          if (day !== run.completedOn) change(kind, day);
        }}
      />
    </li>
  );
}

export function SessionForm({
  game,
  session,
  onDone,
}: {
  game: Game;
  session?: Session;
  onDone: () => void;
}) {
  const { save } = useLibraryActions();
  const [day, setDay] = useState(session?.playedOn ?? today());
  const [hours, setHours] = useState(session ? String(Math.floor(session.minutes / 60)) : "1");
  const [minutes, setMinutes] = useState(session ? String(session.minutes % 60) : "0");
  const [note, setNote] = useState(session?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    const total = Number(hours || 0) * 60 + Number(minutes || 0);
    if (!Number.isInteger(total) || total < 1 || total > 1440) {
      setError("A session is between 1 minute and 24 hours");
      return;
    }
    if (!day || day > today()) {
      setError("Pick a day that has already happened");
      return;
    }
    setBusy(true);
    const saved = await save(
      saveSession(game.slug, session?.id ?? null, { playedOn: day, minutes: total, note }),
    );
    setBusy(false);
    if (saved) onDone();
  }

  return (
    <div className="session-form" role="group" aria-label="Session">
      <label className="fld">
        <span>Day</span>
        <input type="date" value={day} max={today()} onChange={(e) => setDay(e.target.value)} />
      </label>
      <label className="fld">
        <span>Hours</span>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={24}
          value={hours}
          onChange={(e) => setHours(e.target.value)}
        />
      </label>
      <label className="fld">
        <span>Minutes</span>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={59}
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
        />
      </label>
      <label className="fld wide">
        <span>Note, if you like</span>
        <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
      </label>
      {error && (
        <p className="fld-err wide" role="alert">
          {error}
        </p>
      )}
      <div className="btns wide">
        <button type="button" className="btn sm" disabled={busy} onClick={() => void submit()}>
          {session ? "Save session" : "Log it"}
        </button>
        <button type="button" className="btn sm ghost" onClick={onDone}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function Marks({ game }: { game: Game }) {
  const mark = useMark(game.slug);
  const change = useShelfChange();
  return (
    <Block title="Your copy">
      <div className="mark-row">
        <Toggle
          on={mark.favourite}
          label="Favourite"
          onChange={(favourite) => change(shelfApi.mark(game.slug, { favourite }))}
        />
        <Toggle
          on={mark.wishlist}
          label="Wishlist"
          onChange={(wishlist) => change(shelfApi.mark(game.slug, { wishlist }))}
        />
        <label className="fld">
          <span className="sr-only">Do you own it</span>
          <select
            value={mark.owned === null ? "UNKNOWN" : mark.owned ? "YES" : "NO"}
            onChange={(e) =>
              void change(shelfApi.mark(game.slug, { owned: e.target.value as Owned }))
            }
          >
            <option value="UNKNOWN">Owned? Not said</option>
            <option value="YES">I own it</option>
            <option value="NO">I don&apos;t own it</option>
          </select>
        </label>
      </div>
    </Block>
  );
}

/** A chip that is on or off, and shows the new state once the server has it. */
export function Toggle({
  on,
  label,
  onChange,
}: {
  on: boolean;
  label: string;
  onChange: (on: boolean) => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="chip"
      aria-pressed={on}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await onChange(!on);
        setBusy(false);
      }}
    >
      {on ? <Check aria-hidden="true" /> : <Plus aria-hidden="true" />}
      {label}
    </button>
  );
}

/** The game's own achievements: typed in here, or reported by Steam. */
function Achievements({ game }: { game: Game }) {
  const options = gameAchievementsQueryOptions(game.slug);
  const { data: list = [] } = useQuery(options);
  const queryClient = useQueryClient();
  const fail = useFailure();
  const run = async (call: Promise<GameAchievement[]>) => {
    try {
      queryClient.setQueryData(options.queryKey, await call);
    } catch (err) {
      fail(err);
    }
  };
  const done = list.filter((one) => one.unlockedAt).length;
  return (
    <Block title="Achievements">
      {list.length > 0 && (
        <>
          <p className="meta">
            {done} of {list.length} done
          </p>
          <progress className="bar" value={done} max={list.length} aria-label="Achievements" />
          <ul className="awards">
            {list.map((one) => (
              <li key={one.id}>
                <label className="chk">
                  <input
                    type="checkbox"
                    checked={one.unlockedAt !== null}
                    disabled={one.source !== "PLAYER"}
                    onChange={(e) =>
                      void run(achievementsApi.set(game.slug, one.id, e.target.checked))
                    }
                  />
                  <span>{one.name}</span>
                </label>
                <span className="meta">{one.source === "PLAYER" ? "By you" : "From Steam"}</span>
                {one.source === "PLAYER" && (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Delete ${one.name}`}
                    onClick={() => void run(achievementsApi.remove(game.slug, one.id))}
                  >
                    <Trash2 aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      <NewName
        label="New achievement"
        max={120}
        onCreate={(name) => run(achievementsApi.add(game.slug, name))}
      />
    </Block>
  );
}

function Tags({ game }: { game: Game }) {
  const { tags } = useShelf();
  const change = useShelfChange();
  const put = usePut(game);

  async function create(name: string) {
    const shelf = await change(shelfApi.createTag(name));
    const tag = shelf?.tags.find((t) => t.name.toLowerCase() === name.toLowerCase());
    if (tag) await put("TAG", tag.id);
  }

  return (
    <Block title="Tags">
      <div className="chips">
        {tags.map((tag) => (
          <Toggle
            key={tag.id}
            on={tag.games.includes(game.slug)}
            label={tag.name}
            onChange={(on) => put(on ? "TAG" : "UNTAG", tag.id)}
          />
        ))}
      </div>
      <NewName label="New tag" max={30} onCreate={create} />
    </Block>
  );
}

function InCollections({ game }: { game: Game }) {
  const { collections } = useShelf();
  const change = useShelfChange();
  const put = usePut(game);

  async function create(name: string) {
    const known = new Set(collections.map((c) => c.id));
    const shelf = await change(shelfApi.createCollection({ name }));
    const made = shelf?.collections.find((c) => !known.has(c.id));
    if (made) await put("COLLECT", made.id);
  }

  return (
    <Block title="Collections">
      <div className="chips">
        {collections.map((c) => (
          <Toggle
            key={c.id}
            on={c.games.includes(game.slug)}
            label={c.name}
            onChange={(on) => put(on ? "COLLECT" : "UNCOLLECT", c.id)}
          />
        ))}
      </div>
      <NewName label="New collection" max={60} onCreate={create} />
    </Block>
  );
}

/** Puts this game in or takes it out of a tag or collection. */
function usePut(game: Game) {
  const { bulk } = useBulk();
  return (action: "TAG" | "UNTAG" | "COLLECT" | "UNCOLLECT", id: number) =>
    bulk([game.slug], action, String(id));
}

/** A name field with an add button; Enter adds instead of sending the form around it. */
export function NewName({
  label,
  max,
  onCreate,
}: {
  label: string;
  max: number;
  onCreate: (name: string) => Promise<unknown>;
}) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  async function add() {
    if (!name.trim() || busy) return;
    setBusy(true);
    await onCreate(name.trim());
    setBusy(false);
    setName("");
  }
  return (
    <div className="new-name">
      <input
        aria-label={label}
        placeholder={label}
        maxLength={max}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          void add();
        }}
      />
      <button
        type="button"
        className="btn sm ghost"
        disabled={busy || !name.trim()}
        onClick={() => void add()}
      >
        Add
      </button>
    </div>
  );
}
