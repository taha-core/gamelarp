import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { BarChart, RankList } from "@/components/Chart";
import { Segmented } from "@/components/Segmented";
import { Loaded } from "@/components/admin/Loaded";
import { getGameBySlug } from "@/data/catalog";
import { statsQueryOptions, type Stats } from "@/lib/admin";
import { addDays, showDay } from "@/lib/days";

type Series = keyof Stats["series"];

const SERIES: Record<Series, { label: string; unit: string; about: string }> = {
  active: {
    label: "Active players",
    unit: "active players",
    about: "Accounts that used the site while logged in, each once a day",
  },
  players: { label: "New accounts", unit: "new accounts", about: "Accounts made" },
  saves: {
    label: "Games saved",
    unit: "games saved",
    about: "Games added to a library, including ones taken out again since",
  },
  reviews: { label: "Reviews", unit: "reviews", about: "Reviews posted, by guests too" },
  reports: { label: "Reports", unit: "reports", about: "Posts and players reported" },
  catalog: {
    label: "Catalog changes",
    unit: "catalog changes",
    about: "Games added, published, archived, restored, renamed or deleted here",
  },
};

export default function StatsTab() {
  const [days, setDays] = useState("30");
  const [series, setSeries] = useState<Series>("active");
  const stats = useQuery({ ...statsQueryOptions(Number(days)), placeholderData: keepPreviousData });
  return (
    <Loaded query={stats}>
      {(data) => (
        <div className="stack">
          <dl className="tally">
            <Now value={data.now.players} name="accounts" />
            <Now value={data.now.saves} name="games in libraries" />
            <Now value={data.now.reviews} name="reviews shown" />
            <Now value={data.now.suspended} name="suspended" />
          </dl>
          <section className="stack-s">
            <Segmented
              label="How far back"
              options={[
                { value: "30", label: "30 days" },
                { value: "90", label: "90 days" },
                { value: "365", label: "A year" },
              ]}
              value={days}
              onChange={setDays}
            />
            <Segmented
              label="What to count"
              options={(Object.keys(SERIES) as Series[]).map((value) => ({
                value,
                label: SERIES[value].label,
                count: data.series[value].total,
              }))}
              value={series}
              onChange={setSeries}
            />
            <Trend data={data} series={series} />
          </section>
          <section className="stack-s">
            <h2 className="quiet-head">Saved most since {showDay(data.from)}</h2>
            {data.popular.length === 0 ? (
              <p className="meta">Nobody saved a game in this time</p>
            ) : (
              <RankList
                rows={data.popular.map(({ gameSlug, saves }) => ({
                  key: gameSlug,
                  name: (
                    <Link to="/games/$slug" params={{ slug: gameSlug }}>
                      {getGameBySlug(gameSlug)?.title ?? gameSlug}
                    </Link>
                  ),
                  value: saves,
                  show: String(saves),
                }))}
              />
            )}
          </section>
        </div>
      )}
    </Loaded>
  );
}

function Now({ value, name }: { value: number; name: string }) {
  return (
    <div>
      <dd>{value.toLocaleString()}</dd>
      <dt>{name}</dt>
    </div>
  );
}

/** One bar a day, or a week when the days would be too thin to read. */
function Trend({ data, series }: { data: Stats; series: Series }) {
  const { label, unit, about } = SERIES[series];
  const { total, since, days } = data.series[series];
  if (!since) return <p className="meta">{about}. Nothing was counted yet</p>;
  const step = days.length > 40 ? 7 : 1;
  const bars = [];
  // From today back, so that the last bar is always a whole one.
  for (let end = days.length; end > 0; end -= step) {
    const start = Math.max(0, end - step);
    const from = addDays(data.from, start);
    bars.unshift({
      key: from,
      label: showDay(from),
      name:
        step === 1 ? showDay(from) : `${showDay(from)} to ${showDay(addDays(data.from, end - 1))}`,
      value: days.slice(start, end).reduce((sum, n) => sum + n, 0),
    });
  }
  const unknown = since > data.from;
  return (
    <BarChart
      title={label}
      column={label}
      summary={`${total.toLocaleString()} ${unit} from ${showDay(data.from)} to ${showDay(data.to)}`}
      bars={bars}
      show={(value) => value.toLocaleString()}
    >
      <p className="meta">
        {about}. Days are in UTC
        {unknown && `. Counted since ${showDay(since)}, so earlier days say nothing`}
      </p>
    </BarChart>
  );
}
