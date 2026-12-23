import { queryOptions } from "@tanstack/react-query";
import type { VibeOption } from "@/data/catalog";
import { api } from "@/lib/api";
import type { LibraryStatus } from "@/lib/library";

/** Somebody next to what they wrote or did. open: they have a profile page for others. */
export interface Player {
  username: string;
  displayName: string | null;
  avatar: string | null;
  open: boolean;
}

export const playerName = (player: Player | null) =>
  player ? (player.displayName ?? player.username) : "Deleted player";

/** How a post was received. liked: what the reader said, null for nothing yet. */
export interface Received {
  likes: number;
  dislikes: number;
  liked: boolean | null;
}

export type PostType = "REVIEW" | "THREAD" | "REPLY";

export interface Thread extends Received {
  id: number;
  gameSlug: string;
  title: string;
  /** Null in lists. */
  body: string | null;
  spoilers: boolean;
  player: Player | null;
  mine: boolean;
  createdAt: string;
  editedAt: string | null;
  lastActive: string;
  replies: number;
}

export interface Reply extends Received {
  id: number;
  body: string;
  spoilers: boolean;
  player: Player | null;
  mine: boolean;
  createdAt: string;
  editedAt: string | null;
}

export interface ThreadInput {
  gameSlug: string;
  title: string;
  body: string;
  spoilers: boolean;
}

export interface FeedItem {
  id: number;
  kind: "COMPLETED" | "REVIEW" | "COLLECTION";
  player: Player;
  gameSlug: string | null;
  rating: number | null;
  collection: string | null;
  at: string;
}

export interface FeedPage {
  items: FeedItem[];
  more: boolean;
  /** Only with the first page. */
  playing: { player: Player; gameSlug: string }[];
}

export interface Person {
  player: Player;
  note: string | null;
  since: string;
}

export interface People {
  friends: Person[];
  received: Person[];
  sent: Person[];
  following: Person[];
  followers: Person[];
  muted: Person[];
  blocked: Person[];
}

export type PeopleAction =
  | "follow"
  | "unfollow"
  | "request"
  | "accept"
  | "decline"
  | "cancel"
  | "unfriend"
  | "block"
  | "unblock"
  | "mute"
  | "unmute";

export interface Profile {
  username: string;
  displayName: string | null;
  avatar: string | null;
  /** Only the name and picture: the rest is for friends. */
  limited: boolean;
  banner: string | null;
  bio: string | null;
  title: string | null;
  since: string | null;
  stats: { games: number; finished: number; reviews: number } | null;
  favourites: string[] | null;
  /** This visitor may compare games with them. */
  gamesOpen: boolean;
  collections: {
    id: number;
    name: string;
    description: string | null;
    coverSlug: string | null;
    games: string[];
  }[];
  badges: string[];
  /** Accounts elsewhere they chose to show. */
  accounts: { provider: string; name: string; url: string | null }[];
  reviews:
    | {
        id: number;
        gameSlug: string;
        rating: number;
        vibe: VibeOption;
        body: string;
        containsSpoilers: boolean;
        createdAt: string;
      }[]
    | null;
  relation: {
    self: boolean;
    following: boolean;
    friend: "NONE" | "SENT" | "RECEIVED" | "FRIENDS";
    muted: boolean;
  };
}

export interface MyProfile {
  displayName: string | null;
  bio: string | null;
  avatar: string | null;
  banner: string | null;
  title: string | null;
  showStats: boolean;
  showReviews: boolean;
  showBadges: boolean;
  showcase: string[];
  collections: number[];
}

export const PLAY_STYLES = {
  CASUAL: "Just for fun",
  STORY: "Playing the story together",
  COMPETITIVE: "Playing to win",
  HUNTING: "Hunting achievements",
} as const;
export type PlayStyle = keyof typeof PLAY_STYLES;

export interface ListingInput {
  gameSlug: string;
  platform: string;
  crossplay: boolean;
  language: string;
  timezone: string;
  availability: string;
  playStyle: PlayStyle;
  note: string;
  days: number;
}

export interface Listing extends Omit<ListingInput, "note" | "days"> {
  id: number;
  note: string | null;
  player: Player;
  mine: boolean;
  open: boolean;
  expiresAt: string;
  createdAt: string;
}

export interface FinderFilters {
  game?: string | undefined;
  platform?: string | undefined;
  language?: string | undefined;
  style?: string | undefined;
  mine?: boolean | undefined;
}

export const REPORT_REASONS = [
  { value: "SPAM", label: "Spam or advertising" },
  { value: "ABUSE", label: "Insults, threats or hate" },
  { value: "SPOILERS", label: "Spoilers without a warning" },
  { value: "OTHER", label: "Something else" },
] as const;

const enc = encodeURIComponent;
const send = <T>(method: "POST" | "PUT" | "PATCH", path: string, json: unknown = {}) =>
  api<T>(path, { method, body: { json } });

/** Leaves out what isn't set. */
export function query(params: Record<string, string | number | boolean | undefined>): string {
  const set = Object.entries(params).filter(([, v]) => v !== undefined && v !== "" && v !== false);
  return set.length
    ? `?${new URLSearchParams(set.map(([k, v]) => [k, String(v)])).toString()}`
    : "";
}

export const peopleQueryOptions = queryOptions({
  queryKey: ["people"],
  queryFn: () => api<People>("/me/people"),
  staleTime: 30_000,
});

// What one player shows another can be taken back at any moment, so none of it is kept once it
// is off the screen, and coming back asks again.
const FRESH = { staleTime: 0, gcTime: 0, retry: false } as const;

export const profileQueryOptions = (username: string, asVisitor = false) =>
  queryOptions({
    queryKey: ["player", username.toLowerCase(), asVisitor],
    queryFn: () => api<Profile>(`/players/${enc(username)}${asVisitor ? "?as=visitor" : ""}`),
    ...FRESH,
  });

export const playerGamesQueryOptions = (username: string) =>
  queryOptions({
    queryKey: ["player", username.toLowerCase(), "games"],
    queryFn: () =>
      api<{ gameSlug: string; status: LibraryStatus }[]>(`/players/${enc(username)}/games`),
    ...FRESH,
  });

export const myProfileQueryOptions = queryOptions({
  queryKey: ["my-profile"],
  queryFn: () => api<MyProfile>("/me/profile"),
});

export const threadsQueryOptions = (game: string | undefined, page: number) =>
  queryOptions({
    queryKey: ["threads", game ?? "", page],
    queryFn: () => api<{ items: Thread[]; more: boolean }>(`/threads${query({ game, page })}`),
    staleTime: 15_000,
  });

export const threadQueryOptions = (id: number) =>
  queryOptions({
    queryKey: ["thread", id],
    queryFn: () => api<Thread>(`/threads/${id}`),
    ...FRESH,
  });

export const communityApi = {
  act: (username: string, action: PeopleAction, note?: string) =>
    send<People>("POST", `/me/people/${enc(username)}/${action}`, { note }),
  search: (q: string, signal: AbortSignal) =>
    api<Player[]>(`/me/people/search?q=${enc(q)}`, { signal }),
  feed: (before?: number) => api<FeedPage>(`/me/feed${query({ before })}`),
  saveProfile: (changes: Partial<MyProfile>) => send<MyProfile>("PATCH", "/me/profile", changes),
  uploadPicture: (what: "avatar" | "banner", file: File) =>
    api<MyProfile>(`/me/profile/${what}`, { method: "POST", body: { file } }),
  removePicture: (what: "avatar" | "banner") =>
    api<MyProfile>(`/me/profile/${what}`, { method: "DELETE" }),
  startThread: (input: ThreadInput) => send<Thread>("POST", "/me/threads", input),
  editThread: (id: number, input: ThreadInput) => send<Thread>("PUT", `/me/threads/${id}`, input),
  replies: (type: "REVIEW" | "THREAD", id: number, after: number) =>
    api<{ items: Reply[]; more: boolean }>(`/replies${query({ type, id, after })}`),
  reply: (type: "REVIEW" | "THREAD", id: number, body: string, spoilers: boolean) =>
    send<Reply>("POST", "/me/replies", { type, id, body, spoilers }),
  editReply: (reply: Reply, type: "REVIEW" | "THREAD", body: string, spoilers: boolean) =>
    send<Reply>("PUT", `/me/replies/${reply.id}`, { type, id: reply.id, body, spoilers }),
  deletePost: (type: PostType, id: number) =>
    api<undefined>(
      `/me/${{ REVIEW: "reviews", THREAD: "threads", REPLY: "replies" }[type]}/${id}`,
      { method: "DELETE" },
    ),
  react: (type: PostType, id: number, liked: boolean | null) =>
    send<Received>("PUT", "/me/reactions", { type, id, liked }),
  report: (
    type: PostType | "PLAYER" | "LISTING",
    target: string,
    reason: string,
    details: string,
  ) => send<{ message: string }>("POST", "/me/reports", { type, target, reason, details }),
  listings: (filters: FinderFilters, before?: number) =>
    api<{ items: Listing[]; more: boolean }>(`/me/finder${query({ ...filters, before })}`),
  saveListing: (input: ListingInput, id?: number) =>
    id === undefined
      ? send<Listing>("POST", "/me/finder", input)
      : send<Listing>("PUT", `/me/finder/${id}`, input),
  closeListing: (id: number) => send<Listing>("POST", `/me/finder/${id}/close`),
};
