import { queryOptions } from "@tanstack/react-query";
import type { Game } from "@/data/catalog";
import type { PlayMode } from "@/data/facts";
import type { Proof } from "@/lib/account";
import { api } from "@/lib/api";

export type GameState = "DRAFT" | "PUBLISHED" | "ARCHIVED";

export interface ListedGame {
  slug: string;
  title: string;
  state: GameState;
  /** It came with the site, so it can be archived but not deleted. */
  bundled: boolean;
  unpublishedChanges: boolean;
  updatedAt: string | null;
}

export interface OpenedGame {
  slug: string;
  state: GameState;
  bundled: boolean;
  revision: number;
  /** What players see. Null while it was never published. */
  game: Game | null;
  draft: Game | null;
  /** "libraries": 12 */
  uses: Record<string, number>;
  relatedIn: string[];
  oldSlugs: string[];
}

export interface HomeLists {
  featured?: string[];
  freshDrops?: string[];
  trending?: string[];
  hidden?: string[];
}

export interface Announcement {
  id: number;
  text: string;
  link: string | null;
  startsAt: string;
  endsAt: string;
}

export type CaseType = "REVIEW" | "THREAD" | "REPLY" | "LISTING" | "PLAYER";
export interface Case {
  type: CaseType;
  id: number;
  gameSlug: string | null;
  author: string | null;
  text: string | null;
  hidden: boolean;
  /** Deleted since, so there is nothing left to decide. */
  gone: boolean;
  reports: { by: string | null; reason: string; details: string | null; createdAt: string }[];
  resolution: string | null;
  handledBy: string | null;
}

export type Role = "PLAYER" | "MODERATOR" | "ADMIN";
export interface Account {
  id: number;
  username: string;
  email: string | null;
  verified: boolean;
  role: Role;
  createdAt: string;
  lastActive: string | null;
  suspendedAt: string | null;
  suspendedReason: string | null;
  games: number;
  reviews: number;
  upheldReports: number;
}

export type MessageState = "NEW" | "READ" | "RESOLVED" | "ARCHIVED";
export interface Message {
  id: number;
  name: string;
  email: string;
  message: string;
  state: MessageState;
  createdAt: string;
  handledAt: string | null;
  handledBy: string | null;
}

export interface Stats {
  from: string;
  to: string;
  series: Record<
    "players" | "active" | "saves" | "reviews" | "reports" | "catalog",
    { total: number; since: string | null; days: number[] }
  >;
  popular: { gameSlug: string; saves: number }[];
  now: Record<
    "players" | "suspended" | "saves" | "reviews" | "openReports" | "newMessages",
    number
  >;
}

export interface LogEntry {
  id: number;
  actor: string | null;
  action: string;
  targetType: string;
  targetId: string;
  reason: string | null;
  createdAt: string;
}

/** A title from a connected account. gameSlug is the game it looks like, or the one it is. */
export interface TitleMatch {
  provider: string;
  externalId: string;
  title: string;
  gameSlug: string | null;
  state: "REVIEW" | "MATCHED" | "IGNORED";
}

export interface IgdbGame {
  id: number;
  url: string | null;
  title: string;
  description: string | null;
  released: string | null;
  developer: string | null;
  publisher: string | null;
  platforms: string;
  modes: PlayMode[];
  app: string | null;
  addons: string[];
  /** IGDB's ids of pictures. */
  cover: string | null;
  screenshots: string[];
  videos: { name: string; url: string }[];
}

const send = <T>(method: "POST" | "PUT" | "DELETE", path: string, json: unknown = {}) =>
  api<T>(path, { method, body: { json } });
const games = "/admin/games";

/** Never kept for the next person at this computer. */
const fresh = { staleTime: 0, gcTime: 0 };

export const gamesQueryOptions = queryOptions({
  queryKey: ["admin", "games"],
  queryFn: () => api<ListedGame[]>(games),
  ...fresh,
});
export const gameQueryOptions = (slug: string) =>
  queryOptions({
    queryKey: ["admin", "game", slug],
    queryFn: () => api<OpenedGame>(`${games}/${slug}`),
    // The form holds what was typed; loading it again must not reset that.
    staleTime: Infinity,
    gcTime: 0,
  });
export const homeQueryOptions = queryOptions({
  queryKey: ["admin", "home"],
  queryFn: () => api<HomeLists | null>("/admin/home"),
  staleTime: Infinity,
  gcTime: 0,
});
export const announcementsQueryOptions = queryOptions({
  queryKey: ["admin", "announcements"],
  queryFn: () => api<Announcement[]>("/admin/announcements"),
  ...fresh,
});
/** What is waiting for an administrator, for the numbers next to the tabs. */
export const waitingQueryOptions = (connections: boolean) =>
  queryOptions({
    queryKey: ["admin", "waiting"],
    queryFn: async () => {
      const [reports, messages, matches] = await Promise.all([
        api<{ open: number }>("/staff/reports/count"),
        api<{ new: number }>("/admin/messages/count"),
        connections ? api<{ review: number }>("/admin/matches/count") : { review: 0 },
      ]);
      return { reports: reports.open, messages: messages.new, matches: matches.review };
    },
    ...fresh,
  });
export const matchesQueryOptions = (done: boolean, page: number) =>
  queryOptions({
    queryKey: ["admin", "matches", done, page],
    queryFn: () => api<TitleMatch[]>(`/admin/matches?done=${done}&page=${page}`),
    ...fresh,
  });
export const igdbQueryOptions = queryOptions({
  queryKey: ["admin", "igdb"],
  queryFn: () => api<{ configured: boolean }>("/admin/metadata"),
  staleTime: Infinity,
});
export const igdbSearchQueryOptions = (q: string) =>
  queryOptions({
    queryKey: ["admin", "igdb", "search", q],
    queryFn: ({ signal }) =>
      api<{ id: number; title: string; year: number | null; cover: string | null }[]>(
        `/admin/metadata/search?q=${encodeURIComponent(q)}`,
        { signal },
      ),
    retry: false,
    staleTime: 5 * 60_000,
  });
export const igdbGameQueryOptions = (id: number) =>
  queryOptions({
    queryKey: ["admin", "igdb", id],
    queryFn: () => api<IgdbGame>(`/admin/metadata/${id}`),
    retry: false,
    staleTime: 5 * 60_000,
  });
export const reportsQueryOptions = (done: boolean) =>
  queryOptions({
    queryKey: ["admin", "reports", done],
    queryFn: () => api<Case[]>(`/staff/reports?done=${done}`),
    ...fresh,
  });
export const playersQueryOptions = (q: string, show: string, page: number) =>
  queryOptions({
    queryKey: ["admin", "players", q, show, page],
    queryFn: ({ signal }) =>
      api<{ items: Account[]; more: boolean }>(
        `/admin/players?q=${encodeURIComponent(q)}&show=${show}&page=${page}`,
        { signal },
      ),
    ...fresh,
  });
export const messagesQueryOptions = (state: string) =>
  queryOptions({
    queryKey: ["admin", "messages", state],
    queryFn: () => api<Message[]>(`/admin/messages?state=${state}`),
    ...fresh,
  });
export const statsQueryOptions = (days: number) =>
  queryOptions({
    queryKey: ["admin", "stats", days],
    queryFn: () => api<Stats>(`/admin/stats?days=${days}`),
    ...fresh,
  });

export const adminApi = {
  createGame: (slug: string, game: unknown) => send<OpenedGame>("POST", games, { slug, game }),
  saveGame: (slug: string, revision: number, game: unknown) =>
    send<OpenedGame>("PUT", `${games}/${slug}`, { revision, game }),
  publish: (slug: string, revision: number) =>
    send<OpenedGame>("POST", `${games}/${slug}/publish`, { revision }),
  discard: (slug: string, revision: number) =>
    send<OpenedGame>("POST", `${games}/${slug}/discard`, { revision }),
  archive: (slug: string, reason: string) =>
    send<OpenedGame>("POST", `${games}/${slug}/archive`, { reason }),
  restoreGame: (slug: string) => send<OpenedGame>("POST", `${games}/${slug}/restore`),
  rename: (slug: string, to: string) =>
    send<OpenedGame>("POST", `${games}/${slug}/rename`, { slug: to }),
  deleteGame: (slug: string, typed: string) =>
    api(`${games}/${slug}?confirm=${encodeURIComponent(typed)}`, { method: "DELETE" }),
  upload: (file: File) => api<{ url: string }>("/admin/media", { method: "POST", body: { file } }),
  saveHome: (lists: HomeLists) => send<HomeLists>("PUT", "/admin/home", lists),
  announce: (announcement: Omit<Announcement, "id">) =>
    send<Announcement[]>("POST", "/admin/announcements", announcement),
  withdraw: (id: number) => api<Announcement[]>(`/admin/announcements/${id}`, { method: "DELETE" }),
  settle: (one: Case, decision: "HIDE" | "SHOW" | "KEEP", reason = "") =>
    send<Case>("POST", "/staff/reports/settle", { type: one.type, id: one.id, decision, reason }),
  suspend: (id: number, reason: string) =>
    send<Account>("POST", `/admin/players/${id}/suspend`, { reason }),
  restore: (id: number) => send<Account>("POST", `/admin/players/${id}/restore`),
  setRole: (id: number, role: Role, proof: Proof) =>
    send<Account>("POST", `/admin/players/${id}/role`, { role, ...proof }),
  moveMessage: (id: number, state: MessageState) =>
    send<Message>("POST", `/admin/messages/${id}`, { state }),
  decideMatch: ({ provider, externalId }: TitleMatch, slug: string | null) =>
    send<TitleMatch>("POST", "/admin/matches", {
      provider,
      externalId,
      state: slug ? "MATCHED" : "IGNORED",
      gameSlug: slug,
    }),
  takePicture: (id: string, kind: "COVER" | "SHOT") =>
    send<{ url: string }>("POST", `/admin/metadata/picture/${id}?kind=${kind}`),
  log: (before?: number) =>
    api<LogEntry[]>(`/admin/log${before === undefined ? "" : `?before=${before}`}`),
};
