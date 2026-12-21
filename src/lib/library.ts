import { queryOptions } from "@tanstack/react-query";
import { Bookmark, CircleSlash, Gamepad2, Pause, Trophy, type LucideIcon } from "lucide-react";
import { getGameBySlug, getGenreLabel, type Game } from "@/data/catalog";
import { api } from "@/lib/api";

export const LIBRARY_STATUSES = [
  "CURRENTLY_PLAYING",
  "COMPLETED",
  "PLAN_TO_PLAY",
  "ON_HOLD",
  "DROPPED",
] as const;

export type LibraryStatus = (typeof LIBRARY_STATUSES)[number];

/** Label, icon and colour class (st-*, see styles/base.css) for each status. */
export const STATUS_INFO: Record<
  LibraryStatus,
  { label: string; icon: LucideIcon; className: string }
> = {
  CURRENTLY_PLAYING: { label: "Playing", icon: Gamepad2, className: "st-playing" },
  COMPLETED: { label: "Completed", icon: Trophy, className: "st-completed" },
  PLAN_TO_PLAY: { label: "Plan to play", icon: Bookmark, className: "st-plan" },
  ON_HOLD: { label: "On hold", icon: Pause, className: "st-hold" },
  DROPPED: { label: "Dropped", icon: CircleSlash, className: "st-dropped" },
};

/** One game in the player's library, as GET /api/library returns it. */
export interface LibraryEntry {
  gameSlug: string;
  status: LibraryStatus;
  hoursPlayed: number;
  notes: string | null;
  addedAt: string;
  updatedAt: string;
}

export const libraryQueryOptions = queryOptions({
  queryKey: ["library"],
  queryFn: () => api<LibraryEntry[]>("/library"),
  staleTime: 30_000,
});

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
  changes: { status?: LibraryStatus; hoursPlayed?: number; notes?: string },
): Promise<LibraryEntry> {
  return api<LibraryEntry>(`/library/${encodeURIComponent(gameSlug)}`, {
    method: "PATCH",
    body: { json: changes },
  });
}

export function removeFromLibrary(gameSlug: string): Promise<void> {
  return api<void>(`/library/${encodeURIComponent(gameSlug)}`, { method: "DELETE" });
}

export interface LibraryStats {
  total: number;
  hours: number;
  byStatus: Record<LibraryStatus, number>;
}

export function libraryStats(entries: LibraryEntry[]): LibraryStats {
  const byStatus = Object.fromEntries(LIBRARY_STATUSES.map((s) => [s, 0])) as Record<
    LibraryStatus,
    number
  >;
  let hours = 0;
  for (const entry of entries) {
    byStatus[entry.status] += 1;
    hours += entry.hoursPlayed;
  }
  return { total: entries.length, hours, byStatus };
}

export type LibrarySort = "added" | "title" | "year" | "hours" | "pain";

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
export function viewLibrary(entries: LibraryEntry[], view: LibraryView): LibraryItem[] {
  const needle = view.query.trim().toLowerCase();
  const items: LibraryItem[] = [];
  for (const entry of entries) {
    const game = getGameBySlug(entry.gameSlug);
    if (!game) continue;
    if (view.status !== "ALL" && entry.status !== view.status) continue;
    if (needle) {
      const haystack = [game.title, game.developer, ...game.genres.map(getGenreLabel)]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(needle)) continue;
    }
    items.push({ entry, game });
  }
  const byTitle = (a: LibraryItem, b: LibraryItem) => a.game.title.localeCompare(b.game.title);
  const compare: Record<LibrarySort, (a: LibraryItem, b: LibraryItem) => number> = {
    added: (a, b) => a.entry.addedAt.localeCompare(b.entry.addedAt),
    title: byTitle,
    year: (a, b) => a.game.year - b.game.year,
    hours: (a, b) => a.entry.hoursPlayed - b.entry.hoursPlayed,
    pain: (a, b) => a.game.pain - b.game.pain,
  };
  const direction = view.descending ? -1 : 1;
  return items.sort((a, b) => direction * compare[view.sort](a, b) || byTitle(a, b));
}
