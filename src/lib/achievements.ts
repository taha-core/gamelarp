import { queryOptions } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Player } from "@/lib/community";

export interface BadgeInfo {
  key: string;
  name: string;
  text: string;
  /** A title to wear on the profile, for who has the badge. */
  title: string | null;
  /** How many players the share is measured on. Null until enough people play here. */
  players: number | null;
  share: number | null;
}

export interface Challenge {
  key: string;
  name: string;
  text: string;
  joined: boolean;
  progress: number;
  goal: number;
  beaten: boolean;
}

export interface Points {
  points: number;
  level: number;
  levelFrom: number;
  levelNext: number;
  badges: { key: string; earnedAt: string | null; progress: number; goal: number }[];
  recent: { eventKey: string; points: number; happenedOn: string | null }[];
  challenges: Challenge[];
  challengesEnd: string;
}

export interface Place {
  /** Players with the same points share a place. */
  rank: number;
  player: Player;
  points: number;
  level: number;
  me: boolean;
}

export interface Board {
  since: string;
  places: Place[];
  mine: Place | null;
  takingPart: boolean;
}

export interface GameAchievement {
  id: number;
  source: "PLAYER" | "STEAM";
  name: string;
  unlockedAt: string | null;
}

export type BoardWindow = "month" | "year";
export type BoardWho = "all" | "friends";

export const badgesQueryOptions = queryOptions({
  queryKey: ["badges"],
  queryFn: ({ signal }) => api<BadgeInfo[]>("/achievements", { signal }),
  staleTime: 10 * 60_000,
});

export const pointsQueryOptions = queryOptions({
  queryKey: ["points"],
  queryFn: ({ signal }) => api<Points>("/me/points", { signal }),
  staleTime: 0,
});

export const boardQueryOptions = (window: BoardWindow, who: BoardWho) =>
  queryOptions({
    queryKey: ["points", "board", window, who],
    queryFn: ({ signal }) => api<Board>(`/me/leaderboard?window=${window}&who=${who}`, { signal }),
    staleTime: 0,
  });

const own = (slug: string) => `/me/achievements/${slug}`;

export const gameAchievementsQueryOptions = (slug: string) =>
  queryOptions({
    queryKey: ["points", "game", slug],
    queryFn: ({ signal }) => api<GameAchievement[]>(own(slug), { signal }),
    staleTime: 60_000,
  });

export const achievementsApi = {
  join: (key: string) =>
    api<Points>(`/me/challenges/${key}`, { method: "PUT", body: { json: {} } }),
  leave: (key: string) => api<Points>(`/me/challenges/${key}`, { method: "DELETE" }),
  add: (slug: string, name: string) =>
    api<GameAchievement[]>(own(slug), { method: "POST", body: { json: { name, unlocked: true } } }),
  set: (slug: string, id: number, unlocked: boolean) =>
    api<GameAchievement[]>(`${own(slug)}/${id}`, { method: "PUT", body: { json: { unlocked } } }),
  remove: (slug: string, id: number) =>
    api<GameAchievement[]>(`${own(slug)}/${id}`, { method: "DELETE" }),
};
