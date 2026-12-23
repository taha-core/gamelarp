import { queryOptions } from "@tanstack/react-query";
import {
  Bookmark,
  CircleSlash,
  Gamepad2,
  Pause,
  RotateCcw,
  Star,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { getGameBySlug, matchesGame, type Game } from "@/data/catalog";
import { api } from "@/lib/api";
import { today } from "@/lib/days";

/** The statuses as the server stores them. */
export const LIBRARY_STATUSES = [
  "CURRENTLY_PLAYING",
  "COMPLETED",
  "PLAN_TO_PLAY",
  "ON_HOLD",
  "DROPPED",
] as const;

export type LibraryStatus = (typeof LIBRARY_STATUSES)[number];

interface StatusInfo {
  label: string;
  icon: LucideIcon;
  className: string;
}

/** Label, icon and colour class (st-*, see styles/base.css) for each status. */
export const STATUS_INFO: Record<LibraryStatus, StatusInfo> = {
  CURRENTLY_PLAYING: { label: "Playing", icon: Gamepad2, className: "st-playing" },
  COMPLETED: { label: "Completed", icon: Trophy, className: "st-completed" },
  PLAN_TO_PLAY: { label: "Plan to play", icon: Bookmark, className: "st-plan" },
  ON_HOLD: { label: "On hold", icon: Pause, className: "st-hold" },
  DROPPED: { label: "Dropped", icon: CircleSlash, className: "st-dropped" },
};

/**
 * What a player picks from. Replaying is "Playing" with an earlier completion kept, and 100% is
 * "Completed" with everything done, so status totals count them there and nothing twice.
 */
export type LibraryChoice = LibraryStatus | "REPLAYING" | "FULL";

export const CHOICE_INFO: Record<LibraryChoice, StatusInfo> = {
  ...STATUS_INFO,
  REPLAYING: { label: "Replaying", icon: RotateCcw, className: "st-playing" },
  FULL: { label: "100% completed", icon: Star, className: "st-completed" },
};

/** One time through a game. completedOn is null when nobody knows the date. */
export interface Run {
  id: number;
  run: number;
  completed: boolean;
  kind: "MAIN" | "FULL" | null;
  startedOn: string | null;
  completedOn: string | null;
}

export type TimeSource = "MANUAL" | "PROVIDER" | "BOTH";

/** One game in the player's library, as GET /api/library returns it. */
export interface LibraryEntry {
  gameSlug: string;
  status: LibraryStatus;
  hoursPlayed: number;
  notes: string | null;
  addedAt: string;
  updatedAt: string;
  /** From here on: missing from the first version of the server. */
  minutesPlayed?: number;
  undatedMinutes?: number;
  lastPlayedOn?: string | null;
  replaying?: boolean;
  runs?: Run[];
  timeSource?: TimeSource;
  provider?: string | null;
  providerMinutes?: number | null;
  providerSyncedAt?: string | null;
  timeConflict?: boolean;
}

export const completedRuns = (entry: LibraryEntry) => (entry.runs ?? []).filter((r) => r.completed);

export const isFinished = (entry: LibraryEntry) =>
  entry.status === "COMPLETED" || completedRuns(entry).length > 0;

/** Everything done in any run: a later, quicker replay doesn't take that away. */
export const isFull = (entry: LibraryEntry) => completedRuns(entry).some((r) => r.kind === "FULL");

export function choiceOf(entry: LibraryEntry): LibraryChoice {
  if (entry.replaying && entry.status === "CURRENTLY_PLAYING") return "REPLAYING";
  if (entry.status === "COMPLETED" && isFull(entry)) return "FULL";
  return entry.status;
}

/** The choices that make sense for a game right now. A replay needs a first time. */
export function choicesFor(entry: LibraryEntry | undefined, all: boolean): LibraryChoice[] {
  if (!all) return [...LIBRARY_STATUSES];
  const canReplay = entry && (entry.replaying || completedRuns(entry).length > 0);
  return [
    "CURRENTLY_PLAYING",
    ...(canReplay ? (["REPLAYING"] as const) : []),
    "COMPLETED",
    "FULL",
    "PLAN_TO_PLAY",
    "ON_HOLD",
    "DROPPED",
  ];
}

export interface LibraryChanges {
  status?: LibraryStatus;
  hoursPlayed?: number;
  notes?: string;
  replaying?: boolean;
  completion?: "MAIN" | "FULL";
  timeSource?: TimeSource;
}

export function changesFor(choice: LibraryChoice): LibraryChanges {
  if (choice === "REPLAYING") return { replaying: true };
  if (choice === "FULL") return { status: "COMPLETED", completion: "FULL" };
  if (choice === "COMPLETED") return { status: "COMPLETED", completion: "MAIN" };
  return { status: choice };
}

export const libraryQueryOptions = queryOptions({
  queryKey: ["library"],
  queryFn: () => api<LibraryEntry[]>("/library"),
  staleTime: 30_000,
});

const at = (gameSlug: string) => `/library/${encodeURIComponent(gameSlug)}`;

export function addToLibrary(entry: {
  gameSlug: string;
  status: LibraryStatus;
  hoursPlayed?: number;
  notes?: string | null;
}): Promise<LibraryEntry> {
  return api<LibraryEntry>("/library", { method: "POST", body: { json: entry } });
}

export function updateLibraryEntry(
  gameSlug: string,
  changes: LibraryChanges,
): Promise<LibraryEntry> {
  return api<LibraryEntry>(at(gameSlug), {
    method: "PATCH",
    body: { json: { ...changes, day: today() } },
  });
}

export function removeFromLibrary(gameSlug: string): Promise<void> {
  return api<void>(at(gameSlug), { method: "DELETE" });
}

/** Undo of a removal: the game comes back with its dates, sessions, tags and collections. */
export function restoreToLibrary(gameSlug: string): Promise<LibraryEntry> {
  return api<LibraryEntry>(`${at(gameSlug)}/restore`, { method: "POST" });
}

/** The plus and minus buttons: an hour today, or one taken back. */
export function nudgeHours(gameSlug: string, hours: 1 | -1): Promise<LibraryEntry> {
  return api<LibraryEntry>(`${at(gameSlug)}/nudge`, {
    method: "POST",
    body: { json: { hours, day: today() } },
  });
}

export interface Session {
  id: number;
  gameSlug: string;
  playedOn: string;
  minutes: number;
  note: string | null;
  source: string;
}

export const sessionsQueryOptions = queryOptions({
  queryKey: ["library", "sessions"],
  queryFn: () => api<Session[]>("/library/sessions"),
  staleTime: 30_000,
});

export function saveSession(
  gameSlug: string,
  id: number | null,
  session: { playedOn: string; minutes: number; note: string },
): Promise<LibraryEntry> {
  return api<LibraryEntry>(`${at(gameSlug)}/sessions${id === null ? "" : `/${id}`}`, {
    method: id === null ? "POST" : "PUT",
    body: { json: session },
  });
}

export function deleteSession(gameSlug: string, id: number): Promise<LibraryEntry> {
  return api<LibraryEntry>(`${at(gameSlug)}/sessions/${id}`, { method: "DELETE" });
}

export function updateRun(
  gameSlug: string,
  id: number,
  run: { kind: "MAIN" | "FULL"; completedOn: string | null },
): Promise<LibraryEntry> {
  return api<LibraryEntry>(`${at(gameSlug)}/runs/${id}`, { method: "PATCH", body: { json: run } });
}

export interface LibraryStats {
  total: number;
  hours: number;
  /** Finished at least once, so a game being replayed still counts. */
  finished: number;
  byStatus: Record<LibraryStatus, number>;
}

export function libraryStats(entries: LibraryEntry[]): LibraryStats {
  const byStatus = Object.fromEntries(LIBRARY_STATUSES.map((s) => [s, 0])) as Record<
    LibraryStatus,
    number
  >;
  let hours = 0;
  let finished = 0;
  for (const entry of entries) {
    byStatus[entry.status] += 1;
    hours += entry.hoursPlayed;
    if (isFinished(entry)) finished += 1;
  }
  return { total: entries.length, hours, finished, byStatus };
}

export type LibrarySort = "added" | "title" | "year" | "hours" | "pain" | "played";

export interface LibraryView {
  status: LibraryStatus | "ALL";
  query: string;
  sort: LibrarySort;
  descending: boolean;
}

export interface LibraryItem {
  entry: LibraryEntry;
  game: Game;
}

/** Filters, searches and sorts the library for the My Library page. */
export function viewLibrary(
  entries: LibraryEntry[],
  view: LibraryView,
  keep: (entry: LibraryEntry, game: Game) => boolean = () => true,
): LibraryItem[] {
  const items: LibraryItem[] = [];
  for (const entry of entries) {
    const game = getGameBySlug(entry.gameSlug);
    if (!game) continue;
    if (view.status !== "ALL" && entry.status !== view.status) continue;
    if (!matchesGame(game, view.query) || !keep(entry, game)) continue;
    items.push({ entry, game });
  }
  const byTitle = (a: LibraryItem, b: LibraryItem) => a.game.title.localeCompare(b.game.title);
  const compare: Record<LibrarySort, (a: LibraryItem, b: LibraryItem) => number> = {
    added: (a, b) => a.entry.addedAt.localeCompare(b.entry.addedAt),
    title: byTitle,
    year: (a, b) => a.game.year - b.game.year,
    hours: (a, b) => a.entry.hoursPlayed - b.entry.hoursPlayed,
    pain: (a, b) => a.game.pain - b.game.pain,
    played: (a, b) => (a.entry.lastPlayedOn ?? "").localeCompare(b.entry.lastPlayedOn ?? ""),
  };
  const direction = view.descending ? -1 : 1;
  return items.sort((a, b) => direction * compare[view.sort](a, b) || byTitle(a, b));
}
