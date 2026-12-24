import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ProofSheet } from "@/components/account/ProofSheet";
import { Setting, Toggle } from "@/components/account/Setting";
import { Loaded } from "@/components/admin/Loaded";
import { Sheet } from "@/components/Sheet";
import { getGameBySlug } from "@/data/catalog";
import { useFailure } from "@/hooks/use-account";
import {
  PROVIDER_LABELS,
  changeConnection,
  connectionsQueryOptions,
  disconnect,
  previewImport,
  startConnecting,
  startImport,
  syncNow,
  type Connection,
  type FoundGame,
  type ImportPreview,
  type Outcome,
  type ProviderName,
} from "@/lib/connections";
import { showAgo, showMinutes } from "@/lib/days";
import { STATUS_INFO, type LibraryStatus } from "@/lib/library";
import { notify } from "@/lib/notify";

const ABOUT: Record<ProviderName, ReactNode> = {
  STEAM:
    "Logs you in, and reads which games you own, your hours and your achievements, as far as your Steam profile shows them to everyone. You log in on Steam's own page, so GameLarp never sees your password",
  DISCORD:
    "Logs you in, and puts your Discord name on your profile if you want that. GameLarp can't post, read messages or change your Discord status",
  EPIC: (
    <>
      Shows which Epic account is yours. Epic lets no other site read your games, so those come in{" "}
      <Link className="text-link" to="/my-library" search={{ view: "files" }}>
        from a file
      </Link>
    </>
  ),
};

function said(outcome: Outcome, name: string): string {
  switch (outcome) {
    case "connected":
      return `${name} is connected`;
    case "denied":
      return `${name} didn't confirm it, so nothing was connected`;
    case "expired":
      return "That took too long, or it came back to another browser. Start again";
    case "taken":
      return `That ${name} account belongs to another GameLarp account`;
    case "other":
      return `Another ${name} account is connected here. Disconnect it first`;
    case "down":
      return `${name} didn't answer. Try again in a few minutes`;
  }
}

/** Accounts at other places: what each may do, how it went, and the way out. */
export default function ConnectionsTab({
  provider,
  outcome,
}: {
  provider: string | undefined;
  outcome: Outcome | undefined;
}) {
  const query = useQuery(connectionsQueryOptions);
  const queryClient = useQueryClient();
  const syncing = query.data?.some((one) => one.syncing && !one.retryAt) ?? false;
  const was = useRef(false);

  // An update has just ended: the library it changed is out of date.
  useEffect(() => {
    if (was.current && !syncing) {
      for (const key of ["library", "shelf", "notices", "achievements"]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    }
    was.current = syncing;
  }, [syncing, queryClient]);

  const name = PROVIDER_LABELS[provider?.toUpperCase() ?? ""];
  return (
    <div className="settings">
      {outcome && name && (
        <p className={outcome === "connected" ? "form-success" : "form-error"} role="status">
          {said(outcome, name)}
        </p>
      )}
      <Loaded query={query}>
        {(connections) =>
          connections.map((connection) => <Row key={connection.provider} connection={connection} />)
        }
      </Loaded>
    </div>
  );
}

function Row({ connection }: { connection: Connection }) {
  const { provider, connected, importing, syncing } = connection;
  const label = PROVIDER_LABELS[provider] ?? provider;
  const queryClient = useQueryClient();
  const fail = useFailure();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<"connect" | "import" | "leave" | null>(null);

  const put = (next: Connection) =>
    queryClient.setQueryData(connectionsQueryOptions.queryKey, (all) =>
      all?.map((one) => (one.provider === next.provider ? next : one)),
    );
  async function run(call: Promise<Connection>, done?: string) {
    setBusy(true);
    try {
      put(await call);
      if (done) notify.success(done);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Setting title={label} text={ABOUT[provider]}>
      {!connected ? (
        connection.configured || connection.logsIn ? (
          <button type="button" className="btn sm" onClick={() => setOpen("connect")}>
            Connect {label}
          </button>
        ) : (
          <p className="meta">Not set up on this server</p>
        )
      ) : (
        <>
          <p className="setting-value">
            {connection.name ?? `${label} account ${connection.externalId}`}
            <small>{status(connection)}</small>
          </p>
          {connection.lastError && (
            <p className="form-error" role="status">
              {connection.lastError}
              {connection.retryAt &&
                ` The next try is at ${new Date(connection.retryAt).toLocaleTimeString([], { timeStyle: "short" })}.`}
            </p>
          )}
          {provider === "STEAM" && connection.configured && (
            <>
              {importing ? (
                <button
                  type="button"
                  className="btn sm"
                  disabled={busy || (syncing && !connection.retryAt)}
                  onClick={() => void run(syncNow())}
                >
                  {syncing && !connection.retryAt ? "Updating" : "Update now"}
                </button>
              ) : (
                <button type="button" className="btn sm" onClick={() => setOpen("import")}>
                  See your games
                </button>
              )}
              {importing && (
                <button type="button" className="btn sm ghost" onClick={() => setOpen("import")}>
                  Change the import
                </button>
              )}
            </>
          )}
          {!connection.configured && (
            <p className="meta">
              {connection.logsIn
                ? `Logs you in. Reading your games from ${label} isn't set up on this server yet`
                : "Switched off on this server for now"}
            </p>
          )}
          <button type="button" className="btn sm ghost" onClick={() => setOpen("leave")}>
            Disconnect
          </button>
          <div className="toggles">
            {importing && (
              <Toggle
                label="Update every day"
                on={connection.autoSync}
                onChange={(autoSync) => void run(changeConnection(provider, { autoSync }))}
              />
            )}
            <Toggle
              label="Show this account on my profile"
              on={connection.showOnProfile}
              onChange={(showOnProfile) => void run(changeConnection(provider, { showOnProfile }))}
            />
          </div>
        </>
      )}
      {open === "connect" && (
        <ProofSheet
          title={`Connect ${label}`}
          action={`Continue on ${label}`}
          onProof={async (proof) => {
            window.location.assign((await startConnecting(provider, proof)).url);
          }}
          onClose={() => setOpen(null)}
        >
          {connection.logsIn && <p>Whoever has this {label} account can log in to yours then.</p>}
        </ProofSheet>
      )}
      {open === "import" && <ImportSheet onDone={put} onClose={() => setOpen(null)} />}
      {open === "leave" && (
        <Sheet title={`Disconnect ${label}`} onClose={() => setOpen(null)}>
          {(close) => (
            <div className="stack-s">
              <p>
                {provider === "STEAM"
                  ? "Your games, hours, notes and history stay. The achievements Steam reported go, and come back if you connect it again."
                  : `GameLarp forgets your ${label} name and takes it off your profile.`}
                {connection.logsIn && ` ${label} no longer logs you in.`}
              </p>
              <div className="form-end">
                <button
                  type="button"
                  className="btn danger"
                  onClick={() => {
                    close();
                    void run(disconnect(provider), `${label} is disconnected`).then(() =>
                      queryClient.invalidateQueries({ queryKey: ["library"] }),
                    );
                  }}
                >
                  Disconnect
                </button>
                <button type="button" className="btn ghost" onClick={close}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </Sheet>
      )}
    </Setting>
  );
}

function status(connection: Connection): string {
  if (connection.provider !== "STEAM") return "Connected";
  if (!connection.importing) return "Connected, nothing imported yet";
  if (connection.syncing && !connection.retryAt) return "Asking Steam for your games";
  if (!connection.lastSuccessAt) return "No update yet";
  const result = connection.lastResult?.replace(/\.$/, "");
  return `Updated ${showAgo(connection.lastSuccessAt)}${result ? `. ${result}` : ""}`;
}

const PLAYED: (LibraryStatus | "")[] = ["CURRENTLY_PLAYING", "ON_HOLD", "PLAN_TO_PLAY", ""];
const UNPLAYED: (LibraryStatus | "")[] = ["PLAN_TO_PLAY", ""];

/** What an import would do. Nothing happens before the button at the end. */
function ImportSheet({
  onDone,
  onClose,
}: {
  onDone: (connection: Connection) => void;
  onClose: () => void;
}) {
  const preview = useQuery({
    queryKey: ["connections", "preview"],
    queryFn: ({ signal }) => previewImport(signal),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  return (
    <Sheet title="Your games on Steam" className="wide" onClose={onClose}>
      {(close) => (
        <>
          {preview.isPending && <p role="status">Asking Steam, this can take a few seconds</p>}
          {preview.isError && (
            <div className="form-error" role="alert">
              <p>{preview.error.message}</p>
              <button type="button" className="btn sm ghost" onClick={() => void preview.refetch()}>
                Try again
              </button>
            </div>
          )}
          {preview.data && (
            <ImportForm
              found={preview.data}
              onDone={(connection) => {
                onDone(connection);
                close();
              }}
              onCancel={close}
            />
          )}
        </>
      )}
    </Sheet>
  );
}

function ImportForm({
  found,
  onDone,
  onCancel,
}: {
  found: ImportPreview;
  onDone: (connection: Connection) => void;
  onCancel: () => void;
}) {
  const [playedAs, setPlayedAs] = useState<LibraryStatus | "">("ON_HOLD");
  const [unplayedAs, setUnplayedAs] = useState<LibraryStatus | "">("PLAN_TO_PLAY");
  const [skip, setSkip] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (found.total === 0) {
    return (
      <div className="stack-s">
        <p>This Steam account has no games. That is what Steam says, not an error.</p>
        <div className="form-end">
          <button type="button" className="btn ghost" onClick={onCancel}>
            Close
          </button>
        </div>
      </div>
    );
  }
  const goesIn = (game: FoundGame) => (game.minutes > 0 ? playedAs : unplayedAs) !== "";
  const taken = found.fresh.filter((game) => goesIn(game) && !skip.has(game.gameSlug)).length;

  async function submit() {
    setBusy(true);
    try {
      onDone(
        await startImport({
          playedAs: playedAs || null,
          unplayedAs: unplayedAs || null,
          skip: [...skip],
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work.");
      setBusy(false);
    }
  }

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <p className="wide">
        Steam lists {found.total} {found.total === 1 ? "game" : "games"}. {found.fresh.length} of
        them can go into your library
        {found.known.length > 0 &&
          `, ${found.known.length} ${found.known.length === 1 ? "is" : "are"} in it already. Where Steam's hours differ from yours, you pick`}
        .
      </p>
      {found.fresh.length > 0 && (
        <>
          <Choice
            label="Games you have played go in as"
            options={PLAYED}
            value={playedAs}
            onChange={setPlayedAs}
          />
          <Choice
            label="Games you never started go in as"
            options={UNPLAYED}
            value={unplayedAs}
            onChange={setUnplayedAs}
          />
          <details className="wide">
            <summary>
              {taken} of {found.fresh.length} new games, pick which
            </summary>
            <ul className="tick-list">
              {found.fresh.map((game) => (
                <li key={game.gameSlug}>
                  <label className="chk">
                    <input
                      type="checkbox"
                      checked={goesIn(game) && !skip.has(game.gameSlug)}
                      disabled={!goesIn(game)}
                      onChange={(e) => {
                        const next = new Set(skip);
                        if (e.target.checked) next.delete(game.gameSlug);
                        else next.add(game.gameSlug);
                        setSkip(next);
                      }}
                    />
                    <span>{getGameBySlug(game.gameSlug)?.title ?? game.gameSlug}</span>
                    <span className="meta">
                      {game.minutes > 0 ? showMinutes(game.minutes) : "Never started"}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
      {found.waiting.length > 0 && (
        <details className="wide">
          <summary>
            {found.waiting.length === 1 ? "1 looks" : `${found.waiting.length} look`} like a game
            here, staff check that first
          </summary>
          <p className="meta">{found.waiting.join(", ")}</p>
        </details>
      )}
      {found.missing > 0 && (
        <details className="wide">
          <summary>
            {found.missing} {found.missing === 1 ? "isn't" : "aren't"} on GameLarp
          </summary>
          <p className="meta">
            {found.missingTitles.join(", ")}
            {found.missing > found.missingTitles.length &&
              ` and ${found.missing - found.missingTitles.length} more`}
          </p>
        </details>
      )}
      {error && (
        <div className="form-error wide" role="alert">
          {error}
        </div>
      )}
      <div className="form-end wide">
        <button type="submit" className="btn" disabled={busy}>
          {taken === 0
            ? "Only update what I have"
            : `Add ${taken} ${taken === 1 ? "game" : "games"}`}
        </button>
        <button type="button" className="btn ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Choice({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: (LibraryStatus | "")[];
  value: LibraryStatus | "";
  onChange: (value: LibraryStatus | "") => void;
}) {
  return (
    <label className="fld">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as LibraryStatus | "")}>
        {options.map((status) => (
          <option key={status} value={status}>
            {status ? STATUS_INFO[status].label : "Leave them out"}
          </option>
        ))}
      </select>
    </label>
  );
}
