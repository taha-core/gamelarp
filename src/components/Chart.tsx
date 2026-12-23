import { useId, type ReactNode } from "react";
import type { Bar } from "@/lib/overview";

/** Up to three round numbers for the scale at the side. */
export function ticks(max: number): number[] {
  if (max <= 0) return [];
  const power = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 5, 10].map((n) => (n * power) / 2).find((n) => max / n <= 3) ?? power * 5;
  return [1, 2, 3].map((n) => n * step).filter((n) => n <= max);
}

/**
 * Bars for one series over time. Point at a bar, or tab through the table under it, for its value.
 * `scale` turns the values into the unit on the axis (minutes into hours).
 */
export function BarChart({
  title,
  summary,
  bars,
  show,
  scale = (value) => value,
  column,
  children,
}: {
  title: string;
  /** What the chart says, in a sentence. */
  summary: string;
  bars: Bar[];
  show: (value: number) => string;
  scale?: (value: number) => number;
  /** The heading of the values in the table. */
  column: string;
  children?: ReactNode;
}) {
  const id = useId();
  const max = Math.max(...bars.map((bar) => scale(bar.value)), 0);
  const lines = ticks(max);
  return (
    <figure className="graph" aria-labelledby={id}>
      <figcaption>
        <h3 id={id}>{title}</h3>
        {children}
        <p className="meta">{summary}</p>
      </figcaption>
      <div className="plot" aria-hidden="true">
        {lines.map((line) => (
          <span key={line} className="plot-line" style={{ bottom: `${(line / max) * 100}%` }}>
            {line}
          </span>
        ))}
        {bars.map((bar) => (
          <span key={bar.key} className="plot-col">
            <i style={{ height: `${max ? (scale(bar.value) / max) * 100 : 0}%` }} />
            <span className="plot-tip">
              <b>{show(bar.value)}</b> {bar.name}
            </span>
          </span>
        ))}
      </div>
      <div className="plot-labels" aria-hidden="true">
        {bars.map((bar) => (
          <span key={bar.key}>{bar.label}</span>
        ))}
      </div>
      <details className="graph-table">
        <summary>Show as a table</summary>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">{column}</th>
              </tr>
            </thead>
            <tbody>
              {bars.map((bar) => (
                <tr key={bar.key}>
                  <th scope="row">{bar.name}</th>
                  <td>{show(bar.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

/** Rows with a bar behind the number, longest first. */
export function RankList({
  rows,
}: {
  rows: { key: string; name: ReactNode; value: number; show: string }[];
}) {
  const max = Math.max(...rows.map((row) => row.value), 1);
  return (
    <ol className="ranked">
      {rows.map((row) => (
        <li key={row.key}>
          <span>{row.name}</span>
          <span className="n">{row.show}</span>
          <i aria-hidden="true" style={{ width: `${(row.value / max) * 100}%` }} />
        </li>
      ))}
    </ol>
  );
}
