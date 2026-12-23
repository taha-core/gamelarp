import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import { timeSinkHours } from "@/data/catalog";
import { useLibraryActions } from "@/hooks/use-account";
import { useFeature } from "@/hooks/use-features";
import { showMinutes } from "@/lib/days";
import { nudgeHours, type LibraryItem } from "@/lib/library";

/** Hours against the catalog's estimate for the game, with buttons to log one more or less. */
export function Hours({ item }: { item: LibraryItem }) {
  const [busy, setBusy] = useState(false);
  const actions = useLibraryActions();
  const dated = useFeature("history");
  const { entry, game } = item;
  const estimate = timeSinkHours(game);
  const done = estimate ? Math.min(1, entry.hoursPlayed / estimate) : 0;
  const synced = entry.timeSource === "PROVIDER";

  async function log(hours: 1 | -1) {
    setBusy(true);
    await (dated
      ? actions.save(nudgeHours(game.slug, hours))
      : actions.update(game.slug, { hoursPlayed: entry.hoursPlayed + hours }));
    setBusy(false);
  }

  return (
    <div className="hours">
      <div className="hours-line">
        {!synced && (
          <button
            type="button"
            className="icon-btn sm"
            aria-label={`Take an hour off ${game.title}`}
            disabled={busy || (entry.minutesPlayed ?? entry.hoursPlayed) <= 0}
            onClick={() => void log(-1)}
          >
            <Minus aria-hidden="true" />
          </button>
        )}
        <p>
          <b>{entry.minutesPlayed ? showMinutes(entry.minutesPlayed) : `${entry.hoursPlayed}h`}</b>{" "}
          of {game.timeSink}
        </p>
        {!synced && (
          <button
            type="button"
            className="icon-btn sm"
            aria-label={`Log another hour of ${game.title}`}
            disabled={busy || entry.hoursPlayed >= 9999}
            onClick={() => void log(1)}
          >
            <Plus aria-hidden="true" />
          </button>
        )}
      </div>
      <i className="meter" aria-hidden="true">
        <i style={{ transform: `scaleX(${done})` }} />
      </i>
    </div>
  );
}
