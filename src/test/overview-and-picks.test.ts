import { describe, expect, it } from "vitest";
import { getGameBySlug } from "@/data/catalog";
import type { LibraryEntry, LibraryStatus, Session } from "@/lib/library";
import {
  activityBars,
  calendarWeeks,
  milestonesOf,
  minutesByDay,
  overviewOf,
  streaksOf,
} from "@/lib/overview";
import { pickRandom, poolFor, suggest, type Player } from "@/lib/picks";

const entry = (gameSlug: string, status: LibraryStatus, hours = 0, more = {}): LibraryEntry => ({
  gameSlug,
  status,
  hoursPlayed: hours,
  notes: null,
  addedAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  minutesPlayed: hours * 60,
  lastPlayedOn: null,
  runs:
    status === "COMPLETED"
      ? [{ id: 1, run: 1, completed: true, kind: "MAIN", startedOn: null, completedOn: null }]
      : [],
  ...more,
});
const session = (playedOn: string, minutes: number, gameSlug = "hades"): Session => ({
  id: Math.random(),
  gameSlug,
  playedOn,
  minutes,
  note: null,
  source: "PLAYER",
});
const TODAY = "2026-03-10";

describe("overview", () => {
  it("keeps old hours out of the calendar", () => {
    // 40 hours from before, one hour today.
    const sessions = [session(TODAY, 60)];
    const overview = overviewOf([entry("hades", "CURRENTLY_PLAYING", 41)], [], sessions);
    expect(overview.minutes).toBe(41 * 60);
    expect(overview.dated).toBe(60);
    const bars = activityBars(minutesByDay(sessions), "year", TODAY);
    expect(bars.reduce((sum, bar) => sum + bar.value, 0)).toBe(60);
  });
  it("counts finished games out of started ones, and a replay once", () => {
    const again = entry("celeste", "CURRENTLY_PLAYING", 0, {
      replaying: true,
      runs: [
        { id: 1, run: 1, completed: true, kind: "MAIN", startedOn: null, completedOn: null },
        { id: 2, run: 2, completed: false, kind: null, startedOn: null, completedOn: null },
      ],
    });
    const overview = overviewOf(
      [again, entry("hades", "DROPPED"), entry("sifu", "PLAN_TO_PLAY")],
      [{ gameSlug: "stray", favourite: false, wishlist: true, owned: null }],
      [],
    );
    expect(overview).toMatchObject({ started: 2, finished: 1, completion: 50, owned: 0 });
    expect(overviewOf([], [], []).completion).toBeNull();
  });
  it("counts streaks up to today or yesterday", () => {
    expect(streaksOf(["2026-03-08", "2026-03-09"], TODAY)).toEqual({ current: 2, longest: 2 });
    expect(streaksOf(["2026-03-07", "2026-03-08"], TODAY).current).toBe(0);
    expect(streaksOf(["2025-12-31", "2026-01-01", "2026-01-02"], TODAY).longest).toBe(3);
    expect(streaksOf([], TODAY)).toEqual({ current: 0, longest: 0 });
  });
  it("puts a day in its own month and year", () => {
    const days = minutesByDay([session("2025-12-31", 30), session("2026-01-01", 45)]);
    const year = activityBars(days, "year", TODAY);
    expect(year).toHaveLength(12);
    expect(year.find((b) => b.key === "2025-12")?.value).toBe(30);
    expect(year.find((b) => b.key === "2026-01")?.value).toBe(45);
    expect(activityBars(days, "all", TODAY).map((b) => b.value)).toEqual([30, 45]);
    const weeks = calendarWeeks(TODAY);
    expect(weeks.flat().filter(Boolean).at(-1)).toBe(TODAY);
    expect(weeks).toHaveLength(53);
  });
  it("names the last milestone and the next", () => {
    const overview = overviewOf([entry("hades", "COMPLETED", 60)], [], []);
    const { passed, next } = milestonesOf(overview, 0);
    expect(passed).toEqual(["First game finished", "50 hours played"]);
    expect(next.map((n) => n.goal)).toEqual([5, 100, 3]);
  });
});

describe("what should I play next", () => {
  const nobody: Player = { entries: [], marks: [], hidden: [], less: [] };
  const slugs = (picks: { game: { slug: string } }[]) => picks.map((p) => p.game.slug);

  it("works for somebody we know nothing about, without claiming otherwise", () => {
    const picks = suggest({}, nobody);
    expect(picks).toHaveLength(6);
    for (const pick of picks) expect(pick.reason).not.toMatch(/you|your/i);
  });
  it("never breaks an answer, and answers change the result", () => {
    const calm = suggest({ mood: "calm", time: "days" }, nobody);
    for (const { game } of calm) expect(game.pain).toBeLessThanOrEqual(2);
    expect(slugs(calm)).not.toEqual(slugs(suggest({ mood: "hard" }, nobody)));
  });
  it("stays on one pain level when the home page asks for one", () => {
    for (const level of [1, 2, 3, 4, 5]) {
      const picks = suggest({ level }, nobody, 12);
      expect(picks).toHaveLength(12);
      expect(picks.every(({ game }) => game.pain === level)).toBe(true);
    }
  });
  it("only cites what the player really did", () => {
    const player = {
      ...nobody,
      entries: [entry("dark-souls", "COMPLETED", 60), entry("bloodborne", "COMPLETED", 40)],
    };
    const picks = suggest({}, player);
    expect(slugs(picks)).not.toContain("dark-souls");
    const finished = picks.filter((p) => p.reason.startsWith("You finished"));
    expect(finished.length).toBeGreaterThan(0);
    for (const { reason } of finished)
      expect(reason).toMatch(/Dark Souls|Bloodborne|You finished 2/);
    expect(slugs(picks)).not.toEqual(slugs(suggest({}, nobody)));
  });
  it("keeps hidden, dropped and current games out, and finished ones unless asked", () => {
    const player: Player = {
      ...nobody,
      hidden: ["stray"],
      entries: [
        entry("hades", "COMPLETED"),
        entry("celeste", "CURRENTLY_PLAYING"),
        entry("sifu", "DROPPED"),
      ],
    };
    const pool = poolFor({}, player).map((g) => g.slug);
    for (const slug of ["stray", "hades", "celeste", "sifu"]) expect(pool).not.toContain(slug);
    expect(poolFor({ replays: true }, player).map((g) => g.slug)).toContain("hades");
  });
  it("picks only from the backlog when asked", () => {
    const player: Player = {
      ...nobody,
      entries: [entry("hades", "PLAN_TO_PLAY"), entry("sifu", "PLAN_TO_PLAY")],
      marks: [{ gameSlug: "hades", favourite: false, wishlist: false, owned: true }],
    };
    const [pick, ...others] = suggest({ from: "backlog" }, player);
    expect(others).toEqual([]);
    expect(pick).toMatchObject({ game: { slug: "hades" }, reason: expect.stringContaining("own") });
  });
  it("shows fewer of what the player turned down", () => {
    const liked = { ...nobody, entries: [entry("resident-evil-2", "COMPLETED", 20)] };
    const horror = (player: Player) =>
      suggest({}, player, 30).filter((p) => p.game.genres.includes("horror")).length;
    const less = ["resident-evil-4", "resident-evil-3", "outlast"].filter(getGameBySlug);
    expect(horror({ ...liked, less })).toBeLessThan(horror(liked));
  });
  it("draws at random without repeating while there are others", () => {
    const three = [{ slug: "a" }, { slug: "b" }, { slug: "c" }];
    for (let i = 0; i < 20; i++) expect(pickRandom(three, ["a", "b"])?.slug).toBe("c");
    expect(pickRandom([{ slug: "a" }], ["a"])?.slug).toBe("a");
    expect(pickRandom([], [])).toBeUndefined();
  });
});
