import { queryOptions } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Prices } from "@/lib/filters";

/** GIVEAWAY: yours for good. FREE_NOW: costs nothing at the moment, maybe only for a weekend. */
export type PriceKind = "PAID" | "FREE_TO_PLAY" | "GIVEAWAY" | "FREE_NOW";
/** OFF: this server has no price source. WAITING: nothing read for this country yet. */
export type PriceState = "OFF" | "WAITING" | "READY";

/** Amounts are in the currency's smallest unit; `digits` of them come after the point. */
interface Money {
  currency: string;
  digits: number;
}

export interface AllPrices extends Omit<Money, "currency"> {
  currency: string | null;
  state: PriceState;
  region: string;
  checkedAt: string | null;
  stale: boolean;
  regions: string[];
  games: { gameSlug: string; price: number; cut: number; kind: PriceKind }[];
}

export interface Offer extends Money {
  id: number;
  store: string;
  platform: string;
  edition: string;
  url: string | null;
  kind: PriceKind;
  available: boolean;
  /** Null when it isn't known, for example right after a deal ended. */
  price: number | null;
  regularPrice: number | null;
  cut: number;
  dealEndsAt: string | null;
  checkedAt: string;
}

export interface GamePrices {
  state: PriceState;
  region: string;
  edition: string;
  checkedAt: string | null;
  stale: boolean;
  regions: string[];
  offers: Offer[];
}

export interface PricePoint {
  price: number | null;
  regularPrice: number | null;
  kind: PriceKind;
  available: boolean;
  seenAt: string;
}

export interface PriceHistory extends Money {
  offerId: number;
  store: string;
  edition: string;
  region: string;
  /** When GameLarp first saw this offer. There is nothing from before. */
  since: string;
  checkedAt: string;
  lowest: PricePoint | null;
  points: PricePoint[];
}

export type AlertKind = "DROP" | "TARGET" | "PERCENT" | "FREE";
export interface PriceAlert {
  id: number;
  /** Null: every game on the wishlist. */
  gameSlug: string | null;
  kind: AlertKind;
  threshold: number | null;
  region: string;
  currency: string;
  digits: number;
  muted: boolean;
  /** It is the case right now. */
  holds: boolean;
}

const MINUTES = 60_000;
/** A country that was only just asked for is read within seconds. */
const soon = (state: PriceState | undefined) => (state === "WAITING" ? 10_000 : false);

export const allPricesQueryOptions = (region: string, currency: string | null) =>
  queryOptions({
    queryKey: ["prices", region, currency],
    queryFn: ({ signal }) =>
      api<AllPrices>(`/prices?region=${region}${currency ? `&currency=${currency}` : ""}`, {
        signal,
      }),
    staleTime: 10 * MINUTES,
    retry: 1,
    refetchInterval: ({ state }) => soon(state.data?.state),
  });

export const gamePricesQueryOptions = (slug: string, region: string) =>
  queryOptions({
    queryKey: ["prices", "game", slug, region],
    queryFn: ({ signal }) => api<GamePrices>(`/prices/${slug}?region=${region}`, { signal }),
    staleTime: 10 * MINUTES,
    retry: 1,
    refetchInterval: ({ state }) => soon(state.data?.state),
  });

export const priceHistoryQueryOptions = (slug: string, offer: number) =>
  queryOptions({
    queryKey: ["prices", "history", slug, offer],
    queryFn: ({ signal }) =>
      api<PriceHistory>(`/prices/${slug}/history?offer=${offer}`, { signal }),
    staleTime: 10 * MINUTES,
    retry: 1,
  });

export const alertsQueryOptions = queryOptions({
  queryKey: ["alerts"],
  queryFn: () => api<PriceAlert[]>("/me/alerts"),
});
export const addAlert = (alert: {
  gameSlug: string | null;
  kind: AlertKind;
  threshold: number | null;
  region: string;
  currency: string | null;
}) => api<PriceAlert[]>("/me/alerts", { method: "POST", body: { json: alert } });
export const changeAlert = (id: number, change: { threshold?: number; muted?: boolean }) =>
  api<PriceAlert[]>(`/me/alerts/${id}`, { method: "PATCH", body: { json: change } });
export const deleteAlert = (id: number) =>
  api<PriceAlert[]>(`/me/alerts/${id}`, { method: "DELETE" });

export function showPrice(amount: number, { currency, digits }: Money): string {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount / 10 ** digits);
}

/** What an offer costs, in words. Never a zero for a price nobody knows. */
export function sayPrice(offer: Pick<Offer, "price" | "kind" | "available"> & Money): string {
  if (!offer.available) return "Not sold there now";
  if (offer.kind === "FREE_TO_PLAY") return "Free to play";
  if (offer.kind === "GIVEAWAY") return "Free to keep";
  if (offer.kind === "FREE_NOW") return "Free right now";
  return offer.price === null ? "Not known" : showPrice(offer.price, offer);
}

export function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(undefined, { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** For the library's filters and sorting. */
export function toPrices(all: AllPrices | undefined): Prices | undefined {
  if (all?.state !== "READY") return undefined;
  return Object.fromEntries(
    all.games.map((g) => [g.gameSlug, { amount: g.price, free: g.kind !== "PAID", cut: g.cut }]),
  );
}

/** A flat piece of the price line, from one change to the next. */
export interface Step {
  from: number;
  to: number;
  price: number;
  point: PricePoint;
}

/**
 * The line between two moments: a price holds until the next change. Where the store didn't sell
 * the game, or nobody knew the price, there is a gap.
 */
export function stepsOf(points: PricePoint[], from: number, to: number): Step[] {
  return points.flatMap((point, i) => {
    const next = points[i + 1];
    const start = Math.max(from, Date.parse(point.seenAt));
    const end = Math.min(to, next ? Date.parse(next.seenAt) : to);
    return point.available && point.price !== null && end > start
      ? [{ from: start, to: end, price: point.price, point }]
      : [];
  });
}
