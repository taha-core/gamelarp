import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Link2, X } from "lucide-react";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { GameArt, PainBar } from "@/components/GameArt";
import { GamePicker } from "@/components/GamePicker";
import { LibraryControl } from "@/components/LibraryControl";
import { Page } from "@/components/Page";
import { getGenreLabel, resolveGames, type Game } from "@/data/catalog";
import { loadDetails } from "@/data/details";
import { MODE_LABELS, factsOf, modesOf } from "@/data/facts";
import { useFeature } from "@/hooks/use-features";
import { usePrices } from "@/hooks/use-prices";
import { showDay } from "@/lib/days";
import { notify } from "@/lib/notify";
import { countryName, sayPrice } from "@/lib/prices";
import { ratingsQueryOptions } from "@/lib/ratings";
import { compareRequirements } from "@/lib/requirements";
import { motionOn } from "@/motion/prefs";

const TITLE = "Compare games — GameLarp";
const DESCRIPTION = "Put two to four games side by side: pain level, time, platforms and more.";
const MOST = 4;

export const Route = createFileRoute("/compare")({
  validateSearch: (search: Record<string, unknown>): { games?: string | undefined } => ({
    games:
      typeof search["games"] === "string" && /^[a-z0-9,-]+$/.test(search["games"])
        ? search["games"]
        : undefined,
  }),
  loaderDeps: ({ search }) => ({ games: search.games }),
  loader: ({ deps }) => loadDetails(gamesIn(deps.games)),
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
    ],
  }),
  component: ComparePage,
});

const gamesIn = (list = "") => resolveGames([...new Set(list.split(","))]).slice(0, MOST);

interface Row {
  name: string;
  /** What is shown, and what decides whether games differ. Null: not known. */
  of: (game: Game) => { show: ReactNode; same: string } | null;
}

const text = (value: string | null | undefined) => (value ? { show: value, same: value } : null);
const requirement = (label: RegExp) => (game: Game) =>
  text(compareRequirements(game.reqMin ?? [], []).find((row) => label.test(row.label))?.min);

const ROWS: Row[] = [
  {
    name: "Pain level",
    of: (g) => ({ show: <PainBar pain={g.pain} />, same: String(g.pain) }),
  },
  { name: "Main story", of: (g) => text(g.timeSink) },
  { name: "Genres", of: (g) => text(g.genres.map(getGenreLabel).join(", ")) },
  {
    name: "Released",
    of: (g) => {
      const day = factsOf(g)?.released;
      return text(day ? showDay(day) : String(g.year));
    },
  },
  {
    name: "Ways to play",
    of: (g) =>
      text(
        modesOf(g)
          .map((m) => MODE_LABELS[m])
          .join(", "),
      ),
  },
  { name: "Platforms", of: (g) => text(g.platforms) },
  {
    name: "Controller on PC",
    of: (g) => {
      const pad = factsOf(g)?.pad;
      return text(pad && (pad === "full" ? "Full support" : "Partly"));
    },
  },
  { name: "Crossplay", of: (g) => text(factsOf(g)?.cross ? "Yes" : null) },
  {
    name: "Add-ons on Steam",
    of: (g) => {
      const facts = factsOf(g);
      return facts ? text(facts.dlc ? String(facts.dlc) : "None") : null;
    },
  },
  { name: "Studio", of: (g) => text(g.developer) },
  { name: "Publisher", of: (g) => text(g.publisher) },
  { name: "Processor, minimum", of: requirement(/processor|cpu/i) },
  { name: "Graphics, minimum", of: requirement(/graphics|video/i) },
  { name: "Memory, minimum", of: requirement(/^(memory|ram)/i) },
  { name: "Space, minimum", of: requirement(/storage|hard|disk/i) },
];

function ComparePage() {
  const { games: list } = Route.useSearch();
  const navigate = useNavigate({ from: "/compare" });
  const [onlyDifferent, setOnlyDifferent] = useState(false);
  const discovery = useFeature("discovery");
  const { data: ratings } = useQuery({
    ...ratingsQueryOptions,
    enabled: ratingsQueryOptions.enabled === true && discovery,
  });
  const games = gamesIn(list);
  const slugs = games.map((g) => g.slug);
  const show = (next: string[]) =>
    void navigate({ search: { games: next.join(",") || undefined }, replace: true });

  const { all } = usePrices();
  const prices = all.data;
  const priceRows: Row[] =
    prices?.state === "READY" && prices.currency
      ? [
          {
            name: `Price in ${countryName(prices.region)}`,
            of: (g) => {
              const best = prices.games.find((one) => one.gameSlug === g.slug);
              const { digits, currency } = prices;
              return text(
                best && currency && sayPrice({ ...best, digits, currency, available: true }),
              );
            },
          },
        ]
      : [];
  const rows: Row[] = ratings
    ? [
        ...ROWS.slice(0, 2),
        {
          name: "Reviews here",
          of: (g) => {
            const r = ratings[g.slug];
            return text(r && `${r.average.toFixed(1)} of 5, from ${r.count}`);
          },
        },
        ...priceRows,
        ...ROWS.slice(2),
      ]
    : [...priceRows, ...ROWS];
  const shown = rows
    .map((row) => {
      const cells = games.map((game) => row.of(game));
      const known = cells.filter((cell) => cell !== null);
      const differs = games.length > 1 && new Set(cells.map((c) => c?.same ?? "")).size > 1;
      return { row, cells, differs, known: known.length > 0 };
    })
    .filter((r) => r.known && (!onlyDifferent || r.differs));

  return (
    <Page className="compare">
      <header className="wrap page-head">
        <h1 className="display" data-split="">
          Side by side
        </h1>
        <p className="lead">Two to four games, and where they part ways</p>
      </header>
      <section className="wrap stack">
        <div className="compare-tools">
          {games.length < MOST ? (
            <GamePicker
              label={games.length ? "Add another game" : "Pick the first game"}
              exclude={slugs}
              onPick={(game) => show([...slugs, game.slug])}
            />
          ) : (
            <p className="meta">Four is the most that fits. Take one out to add another</p>
          )}
          {games.length > 1 && (
            <>
              <label className="chk">
                <input
                  type="checkbox"
                  checked={onlyDifferent}
                  onChange={(e) => setOnlyDifferent(e.target.checked)}
                />
                Only what differs
              </label>
              <button
                type="button"
                className="btn ghost"
                onClick={() =>
                  void navigator.clipboard.writeText(window.location.href).then(
                    () => notify.success("Link copied"),
                    () => notify.error("Copying is blocked here. Copy the address instead"),
                  )
                }
              >
                <Link2 aria-hidden="true" />
                Copy link
              </button>
            </>
          )}
        </div>
        {games.length === 0 ? (
          <div className="empty small">
            <h2>Nothing to compare yet</h2>
            <p>Search for a game above, or press Compare on a game&apos;s page</p>
          </div>
        ) : (
          <SideBySide games={games}>
            {/* On a phone the rows are laid out as pairs (tools.css), and a browser may then forget
                that this is a table. The roles say it again. */}
            <table
              role="table"
              className="compare-table"
              data-games={games.length}
              style={{ "--games": games.length } as CSSProperties}
            >
              <caption className="sr-only">
                {games.map((g) => g.title).join(", ")}, compared. Rows that differ are marked
              </caption>
              <thead role="rowgroup">
                <tr role="row">
                  <td role="cell" />
                  {games.map((game) => (
                    <th key={game.slug} role="columnheader" scope="col">
                      <div className="compare-game">
                        <GameArt game={game} kind="cover" sizes="200px" />
                        <Link to="/games/$slug" params={{ slug: game.slug }}>
                          {game.title}
                        </Link>
                        <div className="btns">
                          <LibraryControl gameSlug={game.slug} title={game.title} compact />
                          <button
                            type="button"
                            className="icon-btn sm"
                            aria-label={`Take ${game.title} out`}
                            onClick={() => show(slugs.filter((s) => s !== game.slug))}
                          >
                            <X aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody role="rowgroup">
                {shown.map(({ row, cells, differs }) => (
                  <tr key={row.name} role="row" className={differs ? "differs" : undefined}>
                    <th role="rowheader" scope="row">
                      <span>
                        {row.name}
                        {differs && <span className="sr-only"> (different)</span>}
                      </span>
                    </th>
                    {cells.map((cell, i) => (
                      <td key={games[i]!.slug} role="cell">
                        {cell?.show ?? <span className="unknown">Not known</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </SideBySide>
        )}
        {games.length === 1 && <p className="lead">Add a second game to see the differences</p>}
      </section>
    </Page>
  );
}

/** Scrolls sideways when the games don't fit. On a phone that is from the third on, two at a time. */
function SideBySide({ games, children }: { games: Game[]; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const last = games.length - 2;
  const first = Math.max(0, Math.min(at, last));
  /** From the start of one game to the start of the next. */
  const step = () => {
    const [one, two] = box.current!.querySelectorAll<HTMLElement>("thead th");
    return one && two ? two.offsetLeft - one.offsetLeft : 1;
  };
  const move = (by: number) =>
    box.current!.scrollTo({
      left: (first + by) * step(),
      behavior: motionOn ? "smooth" : "instant",
    });
  return (
    <>
      {last > 0 && (
        <div className="compare-pages" role="group" aria-label="Games on screen">
          <p role="status">
            {first + 1} and {first + 2} of {games.length} games
          </p>
          <button
            type="button"
            className="icon-btn"
            aria-label="Previous game"
            aria-disabled={first === 0}
            onClick={() => move(-1)}
          >
            <ArrowLeft aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Next game"
            aria-disabled={first === last}
            onClick={() => move(1)}
          >
            <ArrowRight aria-hidden="true" />
          </button>
        </div>
      )}
      <div
        className="table-scroll"
        ref={box}
        onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / step()))}
      >
        {children}
      </div>
    </>
  );
}
