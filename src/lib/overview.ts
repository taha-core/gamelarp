import { getGameBySlug, type GenreSlug } from "@/data/catalog";
import { addDays } from "@/lib/days";
import { isFinished, type LibraryEntry, type Session } from "@/lib/library";
import type { Mark } from "@/lib/shelf";

// The numbers on My Library's overview. Two kinds of time are kept apart all the way: the lifetime
// total of each game, and sessions, which have a day. Only sessions can fill a calendar.

/** Begun at some point: everything except games that are only planned. */
export const isStarted = (entry: LibraryEntry) =>
  entry.status !== "PLAN_TO_PLAY" || isFinished(entry);

export const minutesOf = (entry: LibraryEntry) => entry.minutesPlayed ?? entry.hoursPlayed * 60;

export interface Overview {
  saved: number;
  owned: number;
  started: number;
  finished: number;
  /** Of the games that were started; null before the first one. */
  completion: number | null;
  minutes: number;
  /** The part of `minutes` that has a day. */
  dated: number;
  mostPlayed: LibraryEntry[];
  recent: LibraryEntry[];
  /** By hours when there are any, otherwise by games. A game counts for each of its genres. */
  genres: { genre: GenreSlug; value: number }[];
  genresBy: "minutes" | "games";
}

export function overviewOf(entries: LibraryEntry[], marks: Mark[], sessions: Session[]): Overview {
  const started = entries.filter(isStarted).length;
  const finished = entries.filter(isFinished).length;
  const minutes = entries.reduce((sum, e) => sum + minutesOf(e), 0);
  const genres = new Map<GenreSlug, number>();
  for (const entry of entries) {
    for (const genre of getGameBySlug(entry.gameSlug)?.genres ?? []) {
      genres.set(genre, (genres.get(genre) ?? 0) + (minutes ? minutesOf(entry) : 1));
    }
  }
  return {
    saved: entries.length,
    owned: marks.filter((m) => m.owned).length,
    started,
    finished,
    completion: started ? Math.round((finished / started) * 100) : null,
    minutes,
    dated: sessions.reduce((sum, s) => sum + s.minutes, 0),
    mostPlayed: entries
      .filter((e) => minutesOf(e) > 0)
      .sort((a, b) => minutesOf(b) - minutesOf(a))
      .slice(0, 5),
    recent: entries
      .filter((e) => e.lastPlayedOn)
      .sort((a, b) => b.lastPlayedOn!.localeCompare(a.lastPlayedOn!))
      .slice(0, 5),
    genres: [...genres]
      .filter(([, value]) => value > 0)
      .map(([genre, value]) => ({ genre, value }))
      .sort((a, b) => b.value - a.value),
    genresBy: minutes ? "minutes" : "games",
  };
}

export function minutesByDay(sessions: Session[]): Map<string, number> {
  const days = new Map<string, number>();
  for (const s of sessions) days.set(s.playedOn, (days.get(s.playedOn) ?? 0) + s.minutes);
  return days;
}

export interface Streaks {
  /** Days in a row up to today, or up to yesterday while today is still open. */
  current: number;
  longest: number;
}

export function streaksOf(days: Iterable<string>, today: string): Streaks {
  const played = [...new Set(days)].sort();
  let longest = 0;
  let run = 0;
  let last = "";
  for (const day of played) {
    run = last && addDays(last, 1) === day ? run + 1 : 1;
    longest = Math.max(longest, run);
    last = day;
  }
  return { current: last === today || last === addDays(today, -1) ? run : 0, longest };
}

export type Span = "month" | "year" | "all";
export interface Bar {
  key: string;
  /** Under the bar; empty where there is no room for one. */
  label: string;
  /** In the tooltip and the table. */
  name: string;
  value: number;
}

const format = (options: Intl.DateTimeFormatOptions, day: string) =>
  new Intl.DateTimeFormat(undefined, { ...options, timeZone: "UTC" }).format(
    new Date(`${day}T12:00:00Z`),
  );

/** Minutes for the last 30 days, the last 12 months, or every year there is. */
export function activityBars(days: Map<string, number>, span: Span, today: string): Bar[] {
  if (span === "month") {
    return Array.from({ length: 30 }, (_, i) => {
      const day = addDays(today, i - 29);
      return {
        key: day,
        label: i % 7 === 1 ? format({ month: "short", day: "numeric" }, day) : "",
        name: format({ weekday: "short", month: "short", day: "numeric" }, day),
        value: days.get(day) ?? 0,
      };
    });
  }
  const sum = (prefix: string) =>
    [...days].reduce((total, [day, n]) => total + (day.startsWith(prefix) ? n : 0), 0);
  const [year = 0, month = 1] = today.split("-").map(Number);
  if (span === "year") {
    return Array.from({ length: 12 }, (_, i) => {
      const at = new Date(Date.UTC(year, month - 12 + i, 1)).toISOString().slice(0, 10);
      return {
        key: at.slice(0, 7),
        label: format({ month: "short" }, at),
        name: format({ month: "long", year: "numeric" }, at),
        value: sum(at.slice(0, 7)),
      };
    });
  }
  const first = Math.min(year, ...[...days.keys()].map((day) => Number(day.slice(0, 4))));
  return Array.from({ length: year - first + 1 }, (_, i) => {
    const name = String(first + i);
    return { key: name, label: name, name, value: sum(name) };
  });
}

/** The 53 weeks up to today, Monday first. Days after today are null. */
export function calendarWeeks(today: string): (string | null)[][] {
  const weekday = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
  const start = addDays(today, -weekday - 52 * 7);
  return Array.from({ length: 53 }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => {
      const at = addDays(start, week * 7 + day);
      return at > today ? null : at;
    }),
  );
}

/** How dark a day is drawn, 0 to 4: nothing, under 1, under 2, under 4 hours, more. */
export const heat = (minutes: number) =>
  minutes === 0 ? 0 : minutes < 60 ? 1 : minutes < 120 ? 2 : minutes < 240 ? 3 : 4;

export interface Milestone {
  label: string;
  value: number;
  goal: number;
}

const GOALS = {
  finished: [1, 5, 10, 25, 50, 100, 200, 300],
  hours: [10, 50, 100, 250, 500, 1000, 2500, 5000, 10000],
  streak: [3, 7, 14, 30, 100, 365],
};

/** The marks a player passed, and the next one of each kind. */
export function milestonesOf(overview: Overview, longestStreak: number) {
  const kinds = [
    {
      value: overview.finished,
      goals: GOALS.finished,
      label: (n: number) => (n === 1 ? "First game finished" : `${n} games finished`),
    },
    {
      value: Math.floor(overview.minutes / 60),
      goals: GOALS.hours,
      label: (n: number) => `${n} hours played`,
    },
    { value: longestStreak, goals: GOALS.streak, label: (n: number) => `${n} days in a row` },
  ];
  const passed: string[] = [];
  const next: Milestone[] = [];
  for (const { value, goals, label } of kinds) {
    const reached = goals.filter((goal) => goal <= value).at(-1);
    const goal = goals.find((g) => g > value);
    if (reached) passed.push(label(reached));
    if (goal) next.push({ label: label(goal), value, goal });
  }
  return { passed, next };
}
