import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  CATALOG,
  GAMES,
  GENRES,
  TOTAL_SCREENSHOTS,
  filterAndSortGames,
  getGameBySlug,
} from "@/data/catalog";
import { validateReviewInput } from "@/lib/reviews";
import { routeTree } from "@/routeTree.gen";

describe("GameLarp catalog & rules", () => {
  it("preserves all 60 games, 8 genres, and full artwork + 389 screenshots", () => {
    expect(GAMES).toHaveLength(60);
    expect(GENRES).toHaveLength(8);
    expect(TOTAL_SCREENSHOTS).toBe(389);
    for (const game of GAMES) {
      expect(game.coverUrl).toBeTruthy();
      expect(game.heroUrl).toBeTruthy();
      expect(game.screenshots.length).toBeGreaterThanOrEqual(5);
    }
    for (const slug of [...CATALOG.freshDrops, ...CATALOG.trending]) {
      expect(getGameBySlug(slug)).toBeDefined();
    }
    for (const group of CATALOG.quickPicks) {
      for (const slug of group.games) {
        expect(getGameBySlug(slug)).toBeDefined();
      }
    }
  });

  it("points every image at a file the Spring Boot server serves", () => {
    const imagesRoot = path.resolve(__dirname, "../../backend/src/main/resources/public");
    for (const game of GAMES) {
      for (const url of [game.coverUrl, game.heroUrl, ...game.screenshots]) {
        expect(url).toMatch(/^\/images\/[a-z0-9-]+\/[a-z0-9-]+\.jpg$/);
        expect(existsSync(path.join(imagesRoot, url ?? "")), `${url} exists`).toBe(true);
      }
    }
  });

  it("filters by genre and pain level and sorts by A-Z, newest, and pain", () => {
    const racing = filterAndSortGames({ genre: "racing", pain: "all", sort: "featured" });
    expect(racing.map((g) => g.slug)).toEqual(["forza-horizon-5", "mario-kart-8-deluxe"]);

    const hardcoreHorror = filterAndSortGames({ genre: "horror", pain: "hard", sort: "pain" });
    expect(
      hardcoreHorror.every((g) => g.genres.includes("horror") && g.painBucket === "hard"),
    ).toBe(true);
    expect(hardcoreHorror.length).toBeGreaterThan(0);

    const newest = filterAndSortGames({ genre: "all", pain: "all", sort: "newest" });
    expect((newest[0]?.year ?? 0) >= (newest[newest.length - 1]?.year ?? 9999)).toBe(true);

    const painDesc = filterAndSortGames({ genre: "all", pain: "all", sort: "pain" });
    expect((painDesc[0]?.pain ?? 0) >= (painDesc[painDesc.length - 1]?.pain ?? 9)).toBe(true);
  });

  it("validates review submissions strictly", () => {
    const missingGame = validateReviewInput({
      gameSlug: "",
      rating: 5,
      vibe: "🔥 Peak",
      authorName: "tester",
      hoursRaw: "12",
      body: "An unforgettable journey from start to finish.",
    });
    expect(missingGame.ok).toBe(false);

    const badHours = validateReviewInput({
      gameSlug: "balatro",
      rating: 5,
      vibe: "🔥 Peak",
      authorName: "tester",
      hoursRaw: "-5",
      body: "An unforgettable journey from start to finish.",
    });
    expect(badHours.ok).toBe(false);

    const shortBody = validateReviewInput({
      gameSlug: "balatro",
      rating: 4,
      vibe: "🔥 Peak",
      authorName: "tester",
      hoursRaw: "",
      body: "Too short",
    });
    expect(shortBody.ok).toBe(false);

    const valid = validateReviewInput({
      gameSlug: "balatro",
      rating: 5,
      vibe: "🔥 Peak",
      authorName: "firelink_andy",
      hoursRaw: "42",
      body: "Best poker roguelike ever made, totally ruined my sleep schedule.",
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.data.hoursPlayed).toBe(42);
    }
  });

  it("matches all migrated routes", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const paths = [
      "/",
      "/library",
      "/categories",
      "/genres/rpg",
      "/games/cyberpunk",
      "/games/balatro",
      "/review",
      "/about",
      "/contact",
    ];
    for (const p of paths) {
      const matches = router.matchRoutes(p);
      expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
    }
  });
});
