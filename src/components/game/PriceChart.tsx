import { useRef, useState } from "react";
import { ticks } from "@/components/Chart";
import { Segmented } from "@/components/Segmented";
import { showDate } from "@/lib/days";
import { sayPrice, showPrice, stepsOf, type PriceHistory } from "@/lib/prices";

const DAY = 864e5;
const SPANS = [
  { value: "30", label: "30 days" },
  { value: "90", label: "3 months" },
  { value: "365", label: "12 months" },
  { value: "all", label: "All of it" },
] as const;
type Span = (typeof SPANS)[number]["value"];

/** One offer's price over time: flat until it changed. Nothing is drawn from before the first look. */
export function PriceChart({ history, place }: { history: PriceHistory; place: string }) {
  const since = Date.parse(history.since);
  const now = Date.parse(history.checkedAt);
  const spans = SPANS.filter((s) => s.value === "all" || now - since > Number(s.value) * DAY);
  const [span, setSpan] = useState<Span>("all");
  const [at, setAt] = useState<number | null>(null);
  const plot = useRef<HTMLDivElement>(null);

  const from = span === "all" ? since : now - Number(span) * DAY;
  const steps = stepsOf(history.points, from, now);
  const unit = 10 ** history.digits;
  const top = Math.max(...steps.map((step) => step.price), 1) / unit;
  const x = (time: number) => ((time - from) / (now - from)) * 100;
  const y = (price: number) => 100 - (price / unit / top) * 100;
  const under = at === null ? undefined : steps.find((step) => at >= step.from && at <= step.to);
  const lowest = history.lowest;
  const where = `${history.store}, ${history.edition === "Standard" ? "standard edition" : history.edition}, ${place}`;

  return (
    <figure className="graph">
      <figcaption>
        <h3>Price history</h3>
        {spans.length > 1 && (
          <div className="graph-tools">
            <Segmented label="Time shown" options={spans} value={span} onChange={setSpan} />
          </div>
        )}
        <p className="meta">
          {lowest?.price != null
            ? `Lowest seen: ${showPrice(lowest.price, history)} on ${showDate(lowest.seenAt)}. `
            : "No paid price seen yet. "}
          {where}, since {showDate(history.since)}, when GameLarp first looked. In{" "}
          {history.currency}
        </p>
      </figcaption>
      {now - since < DAY ? (
        <p className="lead">The line starts tomorrow. One day of prices is only a dot</p>
      ) : (
        <>
          <div
            className="plot price-plot"
            aria-hidden="true"
            ref={plot}
            onPointerMove={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              const share = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
              setAt(from + share * (now - from));
            }}
            onPointerLeave={() => setAt(null)}
          >
            {ticks(top).map((line) => (
              <span key={line} className="plot-line" style={{ bottom: `${(line / top) * 100}%` }}>
                {line.toLocaleString()}
              </span>
            ))}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none">
              <path
                d={steps
                  .map((step, i) => {
                    const joined = i > 0 && steps[i - 1]!.to === step.from;
                    return `${joined ? "V" : `M${x(step.from)} `}${y(step.price)}H${x(step.to)}`;
                  })
                  .join("")}
              />
            </svg>
            {under && at !== null && (
              <span className="plot-cross" style={{ left: `${x(at)}%` }}>
                <i style={{ top: `${y(under.price)}%` }} />
                <span className="plot-tip" data-side={x(at) > 50 ? "left" : "right"}>
                  <b>{sayPrice({ ...under.point, ...history })}</b>{" "}
                  {showDate(new Date(at).toISOString())}
                </span>
              </span>
            )}
          </div>
          <div className="plot-labels price-ends" aria-hidden="true">
            <span>{showDate(new Date(from).toISOString())}</span>
            <span>{showDate(history.checkedAt)}</span>
          </div>
        </>
      )}
      <details className="graph-table">
        <summary>Show as a table</summary>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Changed on</th>
                <th scope="col">Price</th>
                <th scope="col">Usual price</th>
              </tr>
            </thead>
            <tbody>
              {[...history.points]
                .reverse()
                .filter((_, i, all) => i === all.length - 1 || Date.parse(all[i]!.seenAt) >= from)
                .map((point) => (
                  <tr key={point.seenAt}>
                    <th scope="row">{showDate(point.seenAt)}</th>
                    <td>{sayPrice({ ...point, ...history })}</td>
                    <td>
                      {point.regularPrice ? showPrice(point.regularPrice, history) : "Not known"}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
