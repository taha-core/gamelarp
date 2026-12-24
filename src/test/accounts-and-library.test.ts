import { describe, expect, it } from "vitest";
import {
  PASSWORD_RULES,
  passwordChecks,
  safeNextPath,
  usernameFrom,
  validateRegister,
} from "@/lib/auth";
import { libraryStats, viewLibrary, type LibraryEntry, type LibraryView } from "@/lib/library";

describe("password rules (the same ones the server applies)", () => {
  it("accepts a strong password", () => {
    expect(passwordChecks("Larping4Life", "Larping4Life")).toEqual({
      length: true,
      upper: true,
      lower: true,
      digit: true,
      match: true,
    });
  });

  it("flags each missing rule", () => {
    expect(passwordChecks("Short1", "Short1").length).toBe(false);
    expect(passwordChecks("alllowercase1", "").upper).toBe(false);
    expect(passwordChecks("ALLUPPERCASE1", "").lower).toBe(false);
    expect(passwordChecks("NoDigitsHere", "").digit).toBe(false);
    expect(passwordChecks("Larping4Life", "Larping4Lif").match).toBe(false);
  });

  it("counts the 72-byte limit in UTF-8, as bcrypt does", () => {
    const emoji = "😀".repeat(18) + "aA1"; // 18 × 4 bytes + 3 = 75 bytes, but only 39 UTF-16 units
    expect(passwordChecks(emoji, emoji).length).toBe(false);
    expect(passwordChecks("aA1" + "x".repeat(69), "").length).toBe(true);
    expect(passwordChecks("aA1" + "x".repeat(70), "").length).toBe(false);
  });
});

describe("validateRegister", () => {
  const ok = {
    username: "firelink_andy",
    email: "andy@example.com",
    password: "Larping4Life",
    confirmPassword: "Larping4Life",
  };

  it("passes a valid form", () => {
    expect(validateRegister(ok)).toEqual({});
  });

  it("reports each bad field with the server's wording", () => {
    expect(validateRegister({ ...ok, username: "a b" })["username"]).toBe(
      "Username must be 3 to 20 letters, numbers or underscores.",
    );
    expect(validateRegister({ ...ok, email: "nope" })["email"]).toBe(
      "Enter a valid email address.",
    );
    expect(validateRegister({ ...ok, password: "weak", confirmPassword: "weak" })["password"]).toBe(
      PASSWORD_RULES,
    );
    expect(validateRegister({ ...ok, confirmPassword: "Larping4Lyfe" })["confirmPassword"]).toBe(
      "Passwords do not match.",
    );
  });
});

describe("safeNextPath", () => {
  it("keeps paths on this site", () => {
    expect(safeNextPath("/my-library")).toBe("/my-library");
    expect(safeNextPath("/games/hades")).toBe("/games/hades");
  });

  it("refuses anything that could leave the site or loop", () => {
    for (const bad of [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "games",
      "/login",
    ]) {
      expect(safeNextPath(bad)).toBeUndefined();
    }
    expect(safeNextPath(42)).toBeUndefined();
  });
});

describe("My Library filtering and sorting", () => {
  const entry = (gameSlug: string, extra: Partial<LibraryEntry> = {}): LibraryEntry => ({
    gameSlug,
    status: "PLAN_TO_PLAY",
    hoursPlayed: 0,
    notes: null,
    addedAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    ...extra,
  });
  const entries = [
    entry("hades", { status: "COMPLETED", hoursPlayed: 60, addedAt: "2026-03-01T00:00:00Z" }),
    entry("elden-ring", {
      status: "CURRENTLY_PLAYING",
      hoursPlayed: 120,
      addedAt: "2026-01-01T00:00:00Z",
    }),
    entry("balatro", { status: "COMPLETED", hoursPlayed: 5, addedAt: "2026-02-01T00:00:00Z" }),
    entry("no-such-game", { status: "DROPPED" }),
  ];
  const view = (extra: Partial<LibraryView> = {}): LibraryView => ({
    status: "ALL",
    query: "",
    sort: "added",
    descending: true,
    ...extra,
  });
  const slugs = (v: LibraryView) => viewLibrary(entries, v).map((item) => item.entry.gameSlug);

  it("sorts newest first by default and skips games no longer in the catalog", () => {
    expect(slugs(view())).toEqual(["hades", "balatro", "elden-ring"]);
  });

  it("filters by status", () => {
    expect(slugs(view({ status: "COMPLETED" }))).toEqual(["hades", "balatro"]);
    expect(slugs(view({ status: "ON_HOLD" }))).toEqual([]);
  });

  it("searches titles, developers and genres", () => {
    expect(slugs(view({ query: "  ELDEN " }))).toEqual(["elden-ring"]);
    expect(slugs(view({ query: "supergiant" }))).toEqual(["hades"]);
  });

  it("sorts by title and hours in either direction", () => {
    expect(slugs(view({ sort: "title", descending: false }))).toEqual([
      "balatro",
      "elden-ring",
      "hades",
    ]);
    expect(slugs(view({ sort: "hours", descending: true }))).toEqual([
      "elden-ring",
      "hades",
      "balatro",
    ]);
  });

  it("counts statuses and hours", () => {
    const stats = libraryStats(entries);
    expect(stats.total).toBe(4);
    expect(stats.hours).toBe(185);
    expect(stats.byStatus).toEqual({
      CURRENTLY_PLAYING: 1,
      COMPLETED: 2,
      PLAN_TO_PLAY: 0,
      ON_HOLD: 0,
      DROPPED: 1,
    });
  });
});

describe("a username from the name at Steam or Discord", () => {
  it("keeps what a username may have, or suggests nothing", () => {
    expect(usernameFrom("Ada on Steam")).toBe("Ada_on_Steam");
    expect(usernameFrom("✨ [TTV] x_Ninja_x ✨")).toBe("TTV_x_Ninja_x");
    expect(usernameFrom("a very long name that goes on")).toHaveLength(20);
    expect(usernameFrom("漢字")).toBe("");
    expect(usernameFrom(null)).toBe("");
  });
});
