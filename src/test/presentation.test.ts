import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  GAMES,
  filterAndSortGames,
  gamesByPain,
  getFloor,
  hardestGames,
  searchGames,
} from "@/data/catalog";
import { LINEUP } from "@/data/lineup";
import { paletteOf } from "@/data/palettes";
import { fitTitle } from "@/lib/fit-title";
import { compareRequirements } from "@/lib/requirements";

describe("how games are shown", () => {
  it("fits every title on one or two lines, inside the typeface's range, without losing a word", () => {
    for (const { title } of GAMES) {
      const { lines, stretch } = fitTitle(title);
      expect(lines.length, title).toBeLessThanOrEqual(2);
      expect(lines.join(" ")).toBe(title);
      expect(stretch, title).toBeGreaterThanOrEqual(50);
      expect(stretch, title).toBeLessThanOrEqual(150);
    }
  });

  it("has the WebP copies and colours of every game (scripts/make-art.mjs)", () => {
    const images = path.resolve(__dirname, "../../backend/src/main/resources/public/images");
    const own = ["cover-120", "cover-360", "hero-960", "hero-1920", "screenshot-01-800"];
    for (const { slug, coverUrl } of GAMES) {
      // The games whose large pictures are on Steam's servers have three files here.
      const onSteam = coverUrl!.endsWith("/cover-480.webp");
      for (const file of onSteam ? ["cover-120", "cover-480", "hero-960"] : own) {
        expect(existsSync(path.join(images, slug, `${file}.webp`)), `${slug}/${file}`).toBe(true);
      }
      expect(getFloor(slug), slug).toMatch(/^hsl\(/);
    }
  });

  it("has a background palette for every game, and one matched by eye for each opening scene", () => {
    const house = paletteOf(null);
    for (const { slug } of GAMES) {
      expect(paletteOf(slug), slug).not.toEqual(house);
      for (const css of paletteOf(slug))
        expect(css, slug).toMatch(/^(#[\da-f]{6}|hsl\(\d+, \d+%, \d+%\))$/);
    }
    for (const slug of LINEUP) expect(paletteOf(slug)[0], slug).toMatch(/^#/);
  });

  it("searches titles, studios and genres, and ranks the hardest games first", () => {
    expect(searchGames("dark souls").length).toBeGreaterThanOrEqual(3);
    expect(searchGames("FromSoftware").some((g) => g.slug === "elden-ring")).toBe(true);
    expect(searchGames("qqqqq")).toEqual([]);
    const pain = hardestGames(10).map((g) => g.pain);
    expect(pain).toHaveLength(10);
    expect(pain).toEqual([...pain].sort((a, b) => b - a));
    const library = filterAndSortGames({ genre: "all", pain: "all", sort: "pain" });
    expect(library.slice(0, 10)).toEqual(hardestGames(10));
  });

  it("puts every game on the pain wall once, under its own level", () => {
    const levels = gamesByPain();
    expect(levels).toHaveLength(5);
    expect(levels.flat()).toHaveLength(GAMES.length);
    levels.forEach((games, i) => expect(games.every((g) => g.pain === i + 1)).toBe(true));
  });

  it("lines up minimum and recommended specs by name", () => {
    expect(compareRequirements(["OS: Windows 10", "Memory: 8 GB"], ["Memory: 16 GB"])).toEqual([
      { label: "OS", min: "Windows 10", rec: "" },
      { label: "Memory", min: "8 GB", rec: "16 GB" },
    ]);
  });
});
