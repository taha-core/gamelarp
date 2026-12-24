import { queryOptions } from "@tanstack/react-query";
import type { Proof } from "@/lib/account";
import { api } from "@/lib/api";
import type { LibraryStatus } from "@/lib/library";

export type ProviderName = "STEAM" | "DISCORD" | "EPIC";

export const PROVIDER_LABELS: Record<string, string> = {
  STEAM: "Steam",
  DISCORD: "Discord",
  EPIC: "Epic Games",
};

export interface Connection {
  provider: ProviderName;
  /** False while the server has no keys for it. */
  configured: boolean;
  /** Whether it can log players in here. Steam does that without a key. */
  logsIn: boolean;
  connected: boolean;
  externalId: string | null;
  name: string | null;
  /** PRIVATE: connected, but the provider hides the games. */
  state: "CONNECTED" | "PRIVATE" | null;
  showOnProfile: boolean;
  autoSync: boolean;
  /** The player has agreed to an import. */
  importing: boolean;
  lastSuccessAt: string | null;
  lastResult: string | null;
  lastError: string | null;
  /** An update is waiting or running. */
  syncing: boolean;
  /** When the next try is, after one that failed. */
  retryAt: string | null;
}

export interface FoundGame {
  gameSlug: string;
  minutes: number;
  /** What the library says now. Null when the game isn't in it. */
  yours: number | null;
}

export interface ImportPreview {
  total: number;
  fresh: FoundGame[];
  known: FoundGame[];
  /** Titles that look like a game here; staff decide. */
  waiting: string[];
  missing: number;
  missingTitles: string[];
}

/** How a visit to the provider ended, from the address it came back to. */
export const OUTCOMES = ["connected", "denied", "expired", "taken", "other", "down"] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const connectionsQueryOptions = queryOptions({
  queryKey: ["connections"],
  queryFn: () => api<Connection[]>("/me/connections"),
  // An update that waits an hour for Steam doesn't need a look every three seconds.
  refetchInterval: ({ state }) => {
    const busy = state.data?.filter((one) => one.syncing) ?? [];
    return busy.length === 0 ? false : busy.every((one) => one.retryAt) ? 60_000 : 3_000;
  },
});

const base = "/me/connections";
const send = <T>(method: "POST" | "PATCH", path: string, json: unknown = {}) =>
  api<T>(`${base}/${path}`, { method, body: { json } });

export const startConnecting = (provider: string, proof: Proof) =>
  send<{ url: string }>("POST", `${provider.toLowerCase()}/start`, proof);
export const changeConnection = (
  provider: string,
  change: { showOnProfile?: boolean; autoSync?: boolean },
) => send<Connection>("PATCH", provider.toLowerCase(), change);
export const disconnect = (provider: string) =>
  api<Connection>(`${base}/${provider.toLowerCase()}`, { method: "DELETE" });
export const previewImport = (signal?: AbortSignal) =>
  api<ImportPreview>(`${base}/steam/preview`, signal ? { signal } : {});
export const startImport = (choice: {
  playedAs: LibraryStatus | null;
  unplayedAs: LibraryStatus | null;
  skip: string[];
}) => send<Connection>("POST", "steam/import", choice);
export const syncNow = () => send<Connection>("POST", "steam/sync");
