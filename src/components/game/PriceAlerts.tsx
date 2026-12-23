import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { getGameBySlug } from "@/data/catalog";
import { useFailure } from "@/hooks/use-account";
import { notify } from "@/lib/notify";
import {
  addAlert,
  alertsQueryOptions,
  changeAlert,
  countryName,
  deleteAlert,
  showPrice,
  type AlertKind,
  type PriceAlert,
} from "@/lib/prices";

const KINDS: Record<AlertKind, string> = {
  DROP: "It gets cheaper",
  TARGET: "It costs this or less",
  PERCENT: "It is at least this much off",
  FREE: "It costs nothing for a while",
};

/** Saves an alert and shows the list the server answers with. False after a failure. */
function useAlertAction() {
  const queryClient = useQueryClient();
  const fail = useFailure();
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<PriceAlert[]>): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    try {
      queryClient.setQueryData(alertsQueryOptions.queryKey, await action());
      return true;
    } catch (err) {
      fail(err);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

/** A new alert for one game, or for everything on the wishlist. */
export function AlertForm({
  gameSlug,
  region,
  money,
  onDone,
}: {
  gameSlug: string | null;
  region: string;
  /** What a target price is in. Without it there is no target to set. */
  money?: { currency: string; digits: number } | undefined;
  onDone?: () => void;
}) {
  const { busy, run } = useAlertAction();
  const [kind, setKind] = useState<AlertKind>("DROP");
  const [number, setNumber] = useState("");
  const kinds = (Object.keys(KINDS) as AlertKind[]).filter(
    (one) => one !== "TARGET" || (gameSlug !== null && money),
  );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const value = Number(number.replace(",", "."));
    const saved = await run(() =>
      addAlert({
        gameSlug,
        kind,
        threshold:
          kind === "TARGET"
            ? Math.round(value * 10 ** (money?.digits ?? 2))
            : kind === "PERCENT"
              ? value
              : null,
        region,
        currency: kind === "TARGET" ? (money?.currency ?? null) : null,
      }),
    );
    if (saved) {
      notify.success("Alert saved");
      onDone?.();
    }
  };

  return (
    <form className="form alert-form" onSubmit={(e) => void submit(e)}>
      <label className="fld">
        <span>Tell me when</span>
        <select value={kind} onChange={(e) => setKind(e.target.value as AlertKind)}>
          {kinds.map((one) => (
            <option key={one} value={one}>
              {KINDS[one]}
            </option>
          ))}
        </select>
      </label>
      {(kind === "TARGET" || kind === "PERCENT") && (
        <label className="fld">
          <span>{kind === "TARGET" ? `Price in ${money?.currency}` : "Percent off"}</span>
          <input
            type="text"
            inputMode="decimal"
            required
            pattern={kind === "TARGET" ? "[0-9]+([.,][0-9]+)?" : "[1-9][0-9]?"}
            title={kind === "TARGET" ? "A number, like 14.99" : "A whole number from 1 to 99"}
            value={number}
            onChange={(e) => setNumber(e.target.value)}
          />
        </label>
      )}
      <p className="meta wide">
        Stores: {countryName(region)}. You hear about it once, and again only after it stopped and
        came back
      </p>
      <div className="btns wide">
        <button type="submit" className="btn" disabled={busy}>
          Save the alert
        </button>
      </div>
    </form>
  );
}

/** The player's alerts: all of them, or one game's. */
export function AlertList({ gameSlug }: { gameSlug?: string }) {
  const { data = [] } = useQuery(alertsQueryOptions);
  const shown = gameSlug ? data.filter((alert) => alert.gameSlug === gameSlug) : data;
  if (shown.length === 0) return null;
  return (
    <ul className="alerts" aria-label="Your price alerts">
      {shown.map((alert) => (
        <Row key={alert.id} alert={alert} named={!gameSlug} />
      ))}
    </ul>
  );
}

function sayAlert(alert: PriceAlert): string {
  if (alert.kind === "TARGET") return `At ${showPrice(alert.threshold ?? 0, alert)} or less`;
  if (alert.kind === "PERCENT") return `At least ${alert.threshold}% off`;
  return alert.kind === "FREE" ? "When it costs nothing" : "When it gets cheaper";
}

function Row({ alert, named }: { alert: PriceAlert; named: boolean }) {
  const { busy, run } = useAlertAction();
  const [editing, setEditing] = useState(false);
  const target = alert.kind === "TARGET";
  const [number, setNumber] = useState(
    target ? String((alert.threshold ?? 0) / 10 ** alert.digits) : String(alert.threshold),
  );
  const game = alert.gameSlug ? getGameBySlug(alert.gameSlug) : undefined;
  const name = alert.gameSlug ? (game?.title ?? alert.gameSlug) : "Your wishlist";
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const value = Number(number.replace(",", "."));
    const threshold = target ? Math.round(value * 10 ** alert.digits) : value;
    if (await run(() => changeAlert(alert.id, { threshold }))) setEditing(false);
  };
  return (
    <li>
      <div>
        {named &&
          (alert.gameSlug ? (
            <Link to="/games/$slug" params={{ slug: alert.gameSlug }} hash="prices">
              {name}
            </Link>
          ) : (
            <Link to="/my-library" search={{ shelf: "wishlist" }}>
              {name}
            </Link>
          ))}
        <p>{sayAlert(alert)}</p>
        <p className="meta">
          {countryName(alert.region)}
          {alert.muted ? ", muted" : alert.holds && ", true right now"}
        </p>
      </div>
      {editing ? (
        <form className="alert-edit" onSubmit={(e) => void save(e)}>
          <input
            type="text"
            inputMode="decimal"
            required
            aria-label={target ? `Price in ${alert.currency}` : "Percent off"}
            value={number}
            onChange={(e) => setNumber(e.target.value)}
          />
          <button type="submit" className="btn sm" disabled={busy}>
            Save
          </button>
        </form>
      ) : (
        <div className="btns">
          {alert.threshold !== null && (
            <button type="button" className="btn sm ghost" onClick={() => setEditing(true)}>
              Edit<span className="sr-only"> the alert for {name}</span>
            </button>
          )}
          <button
            type="button"
            className="btn sm ghost"
            disabled={busy}
            onClick={() => void run(() => changeAlert(alert.id, { muted: !alert.muted }))}
          >
            {alert.muted ? "Unmute" : "Mute"}
            <span className="sr-only"> the alert for {name}</span>
          </button>
          <button
            type="button"
            className="btn sm ghost"
            disabled={busy}
            onClick={() => void run(() => deleteAlert(alert.id))}
          >
            Delete<span className="sr-only"> the alert for {name}</span>
          </button>
        </div>
      )}
    </li>
  );
}
