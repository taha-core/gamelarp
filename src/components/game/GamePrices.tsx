import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Bell } from "lucide-react";
import { useState } from "react";
import { AlertForm, AlertList } from "@/components/game/PriceAlerts";
import { PriceChart } from "@/components/game/PriceChart";
import { Sheet } from "@/components/Sheet";
import type { Game } from "@/data/catalog";
import { useSession } from "@/hooks/use-account";
import { usePrices } from "@/hooks/use-prices";
import { showAgo, showDate } from "@/lib/days";
import {
  countryName,
  gamePricesQueryOptions,
  priceHistoryQueryOptions,
  sayPrice,
  showPrice,
  type GamePrices as Prices,
  type Offer,
} from "@/lib/prices";

/** What the game costs in the stores of one country, how that changed, and alerts for it. */
export default function GamePrices({ game }: { game: Game }) {
  const { region, setRegion, currency } = usePrices();
  const query = useQuery(gamePricesQueryOptions(game.slug, region));
  const [asking, setAsking] = useState(false);
  const { user } = useSession();
  const prices = query.data;
  const place = countryName(region);

  if (query.isError) {
    return (
      <div className="form-error" role="alert">
        <p>The prices didn&apos;t load. {query.error.message}</p>
        <button type="button" className="btn sm ghost" onClick={() => void query.refetch()}>
          Try again
        </button>
      </div>
    );
  }
  // The key keeps React from turning this box into the first part of the real thing, which the
  // browser would count as a jump of the page.
  if (!prices) return <div key="wait" className="ghost-box" role="status" aria-label="Loading" />;

  const countries = [...new Set([...prices.regions, region])].sort((a, b) =>
    countryName(a).localeCompare(countryName(b)),
  );
  return (
    <>
      <div className="price-tools">
        <label className="fld">
          <span>Country</span>
          <select value={region} onChange={(e) => setRegion(e.target.value)}>
            {countries.map((code) => (
              <option key={code} value={code}>
                {countryName(code)}
              </option>
            ))}
          </select>
        </label>
        {user ? (
          <button type="button" className="btn ghost" onClick={() => setAsking(true)}>
            <Bell aria-hidden="true" />
            Price alert
          </button>
        ) : (
          <Link className="btn ghost" to="/login" search={{ next: `/games/${game.slug}#prices` }}>
            <Bell aria-hidden="true" />
            Log in for price alerts
          </Link>
        )}
      </div>
      {prices.state === "WAITING" ? (
        <p className="lead" role="status">
          {user
            ? `Nothing from ${place} yet. It's being read now, so give it a minute`
            : `Nothing from ${place} yet. Pick another country`}
        </p>
      ) : prices.offers.length === 0 ? (
        <p className="lead">No store in {place} lists a price for it</p>
      ) : (
        <Offers prices={prices} slug={game.slug} place={place} wanted={currency} />
      )}
      {asking && (
        <Sheet title={`Price alerts for ${game.title}`} onClose={() => setAsking(false)}>
          {(close) => (
            <>
              <AlertList gameSlug={game.slug} />
              <AlertForm
                gameSlug={game.slug}
                region={region}
                money={
                  prices.offers.find((offer) => offer.currency === currency) ?? prices.offers[0]
                }
                onDone={close}
              />
            </>
          )}
        </Sheet>
      )}
    </>
  );
}

function Offers({
  prices,
  slug,
  place,
  wanted,
}: {
  prices: Prices;
  slug: string;
  place: string;
  wanted: string | null;
}) {
  const [picked, setPicked] = useState<number>();
  const currencies = [...new Set(prices.offers.map((offer) => offer.currency))];
  // Another country brings other offers.
  const shown = prices.offers.find((offer) => offer.id === picked) ?? prices.offers[0]!;
  const history = useQuery(priceHistoryQueryOptions(slug, shown.id));
  const ending = prices.offers.some((offer) => offer.dealEndsAt);
  return (
    <>
      <div className="table-scroll">
        <table className="data-table offers">
          <caption className="sr-only">Stores in {place}, cheapest first</caption>
          <thead>
            <tr>
              <th scope="col">Store</th>
              <th scope="col">Now</th>
              <th scope="col">Usual price</th>
              {ending && <th scope="col">Until</th>}
            </tr>
          </thead>
          <tbody>
            {prices.offers.map((offer) => (
              <tr key={offer.id}>
                <th scope="row">
                  {offer.url ? (
                    <a href={offer.url} target="_blank" rel="noopener noreferrer">
                      {offer.store}
                      <ArrowUpRight aria-hidden="true" />
                    </a>
                  ) : (
                    offer.store
                  )}
                </th>
                <td>
                  <Now offer={offer} />
                </td>
                <td>{offer.regularPrice ? showPrice(offer.regularPrice, offer) : "–"}</td>
                {ending && <td>{offer.dealEndsAt ? showDate(offer.dealEndsAt) : "–"}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="meta facts-source">
        <span>
          {prices.edition === "Standard" ? "Standard edition" : prices.edition} on PC, in{" "}
          {currencies.join(" and ")}.{" "}
          {wanted && !currencies.includes(wanted) && `No store there asks for ${wanted}. `}
          Prices and links from{" "}
          <a href="https://isthereanydeal.com/" target="_blank" rel="noopener noreferrer">
            IsThereAnyDeal
          </a>
          , checked {showAgo(prices.checkedAt!)}.{" "}
          {prices.stale && "That is a while ago, so look at the store before you buy."}
        </span>
      </p>
      <div className="price-history">
        {prices.offers.length > 1 && (
          <label className="fld">
            <span>History of</span>
            <select value={shown.id} onChange={(e) => setPicked(Number(e.target.value))}>
              {prices.offers.map((offer) => (
                <option key={offer.id} value={offer.id}>
                  {offer.store}
                  {currencies.length > 1 && `, ${offer.currency}`}
                </option>
              ))}
            </select>
          </label>
        )}
        {history.data ? (
          <PriceChart key={shown.id} history={history.data} place={place} />
        ) : history.isError ? (
          <p className="meta">The history didn&apos;t load. {history.error.message}</p>
        ) : (
          <div className="ghost-box" role="status" aria-label="Loading" />
        )}
      </div>
    </>
  );
}

function Now({ offer }: { offer: Offer }) {
  return (
    <>
      <b>{sayPrice(offer)}</b>
      {offer.kind === "PAID" && offer.cut > 0 && <span className="cut">{offer.cut}% off</span>}
      {offer.kind === "FREE_NOW" && <small>The store says for how long, and if you keep it</small>}
    </>
  );
}
