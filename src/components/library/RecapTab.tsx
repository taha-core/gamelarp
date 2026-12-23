import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { RecapView } from "@/components/library/RecapView";
import { Sheet } from "@/components/Sheet";
import { useFailure } from "@/hooks/use-account";
import { showMinutes, today } from "@/lib/days";
import { notify } from "@/lib/notify";
import { RECAP_PARTS, recapApi, type RecapPart } from "@/lib/recap";

export default function RecapTab() {
  const thisYear = Number(today().slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const [sharing, setSharing] = useState(false);
  const recap = useQuery({
    queryKey: ["overview", "recap", year],
    queryFn: () => recapApi.get(year),
  });
  const queryClient = useQueryClient();
  const fail = useFailure();
  const shareKey = ["overview", "recap-share"];
  const share = useQuery({ queryKey: shareKey, queryFn: recapApi.shared }).data;
  const data = recap.data;
  const years = [...new Set([thisYear, ...(data?.years ?? [])])].sort((a, b) => b - a);

  return (
    <div className="stack">
      <div className="recap-head">
        <label className="fld">
          <span className="sr-only">Year</span>
          <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </label>
        {data && (data.minutes || data.finished?.length) ? (
          <button type="button" className="btn ghost" onClick={() => setSharing(true)}>
            Share this year
          </button>
        ) : null}
      </div>
      {share && (
        <div className="share-line">
          <p className="wide">
            Your {share.year} is shared. Anyone with the link sees the parts you picked, as they
            were then
          </p>
          <input
            readOnly
            aria-label="Link to your shared year"
            value={`${window.location.origin}/shared/${share.token}`}
            onFocus={(e) => e.target.select()}
          />
          <button
            type="button"
            className="btn sm ghost"
            onClick={() => {
              recapApi.unshare().then(() => {
                queryClient.setQueryData(shareKey, null);
                notify.success("The link is closed");
              }, fail);
            }}
          >
            Stop sharing
          </button>
        </div>
      )}
      {recap.isPending && <div className="ghost-box" role="status" aria-label="Loading" />}
      {recap.isError && (
        <div className="form-error" role="alert">
          <p>{recap.error.message}</p>
          <button type="button" className="btn sm ghost" onClick={() => void recap.refetch()}>
            Try again
          </button>
        </div>
      )}
      {data &&
        (data.minutes || data.finished?.length ? (
          <RecapView recap={data} />
        ) : (
          <div className="empty small">
            <h2>Nothing with a date in {year}</h2>
            <p>Log sessions with the day you played, or finish a game, and this page fills up</p>
          </div>
        ))}
      {data && (data.undatedMinutes > 0 || data.undatedFinished > 0) && (
        <p className="meta">
          Not in any year, because nobody knows when:{" "}
          {[
            data.undatedMinutes > 0 && showMinutes(data.undatedMinutes),
            data.undatedFinished > 0 &&
              `${data.undatedFinished} finished ${data.undatedFinished === 1 ? "game" : "games"}`,
          ]
            .filter(Boolean)
            .join(" and ")}
          . You can add dates in a game&apos;s dialog
        </p>
      )}
      {sharing && (
        <ShareSheet
          year={year}
          onClose={() => setSharing(false)}
          onShared={() => void queryClient.invalidateQueries({ queryKey: shareKey })}
        />
      )}
    </div>
  );
}

/** Shows exactly what visitors will see before there is a link. */
function ShareSheet({
  year,
  onClose,
  onShared,
}: {
  year: number;
  onClose: () => void;
  onShared: () => void;
}) {
  const [parts, setParts] = useState<RecapPart[]>(["time", "games", "genres"]);
  const [busy, setBusy] = useState(false);
  const fail = useFailure();
  const preview = useQuery({
    queryKey: ["overview", "recap-preview", year, parts.join()],
    queryFn: () => recapApi.preview(year, parts),
    placeholderData: (last) => last,
  });
  return (
    <Sheet title={`Share your ${year}`} className="game-sheet" onClose={onClose}>
      {(close) => (
        <>
          <p className="lead">
            Pick what the page shows. Notes are never on it, and it stays as it is now until you
            close the link
          </p>
          <fieldset className="radio-list">
            <legend>On the page</legend>
            {RECAP_PARTS.map(({ value, label }) => (
              <label key={value} className="chk">
                <input
                  type="checkbox"
                  checked={parts.includes(value)}
                  onChange={(e) =>
                    setParts(
                      e.target.checked ? [...parts, value] : parts.filter((part) => part !== value),
                    )
                  }
                />
                {label}
              </label>
            ))}
          </fieldset>
          <section className="block" aria-label="What visitors will see">
            <h3>What visitors will see</h3>
            {preview.data?.name && <p className="lead">{preview.data.name}</p>}
            {preview.data && <RecapView recap={preview.data} />}
          </section>
          <div className="form-end">
            <button
              type="button"
              className="btn"
              disabled={busy || parts.every((part) => part === "name")}
              onClick={async () => {
                setBusy(true);
                try {
                  await recapApi.share(year, parts);
                  onShared();
                  notify.success("Your year has a link now");
                  close();
                } catch (err) {
                  fail(err);
                }
                setBusy(false);
              }}
            >
              Create the link
            </button>
            <button type="button" className="btn ghost" onClick={close}>
              Cancel
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}
