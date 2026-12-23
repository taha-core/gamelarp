import type { GenreSlug } from "@/data/catalog";
import { api } from "@/lib/api";

// A player's year (backend/.../history/RecapService.java).

/** What a page about a year can hold. A shared one only has the parts its player picked. */
export interface RecapParts {
  year: number;
  name?: string;
  minutes?: number;
  days?: number;
  /** Minutes for January to December. */
  months?: number[];
  topGames?: { gameSlug: string; minutes: number }[];
  topGenres?: { genre: GenreSlug; minutes: number }[];
  finished?: { gameSlug: string; day: string; replay: boolean; full: boolean }[];
  longest?: { gameSlug: string; day: string; minutes: number } | null;
  streak?: { days: number; from: string; to: string } | null;
}

export interface Recap extends RecapParts {
  years: number[];
  undatedMinutes: number;
  undatedFinished: number;
}

export type RecapPart = "name" | "time" | "games" | "genres" | "finished" | "moments";
export const RECAP_PARTS: { value: RecapPart; label: string }[] = [
  { value: "name", label: "Your name" },
  { value: "time", label: "Hours and months" },
  { value: "games", label: "Most played games" },
  { value: "genres", label: "Genres" },
  { value: "finished", label: "Finished games" },
  { value: "moments", label: "Longest session and streak" },
];

export interface RecapShare {
  token: string;
  year: number;
  parts: RecapPart[];
}

const post = <T>(path: string, year: number, parts: RecapPart[]) =>
  api<T>(`/me/recap${path}`, { method: "POST", body: { json: { year, parts } } });

export const recapApi = {
  get: (year: number) => api<Recap>(`/me/recap?year=${year}`),
  preview: (year: number, parts: RecapPart[]) => post<RecapParts>("/preview", year, parts),
  share: (year: number, parts: RecapPart[]) => post<RecapShare>("/share", year, parts),
  shared: async () => (await api<RecapShare | undefined>("/me/recap/share")) ?? null,
  unshare: () => api<void>("/me/recap/share", { method: "DELETE" }),
};
