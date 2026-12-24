import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getGameBySlug } from "@/data/catalog";
import cutouts from "@/data/cutouts.json";
import { LINEUP } from "@/data/lineup";
import { CAST, figureOf, figureUrl, sceneOf, sceneStyle } from "@/data/figures";
import figures from "@/data/figures.json";
import { POSTERS, cutoutOf, posterStyle } from "@/data/posters";
import { cutoutUrl } from "@/data/scene-files";

const elden = getGameBySlug("elden-ring")!;

describe("the scenes of the featured games", () => {
  it("covers the whole lineup, under slugs that exist", () => {
    for (const slug of LINEUP) expect(POSTERS).toHaveProperty(slug);
    for (const slug of Object.keys(POSTERS)) expect(getGameBySlug(slug)?.slug).toBe(slug);
  });

  it("gives every featured game a background and a character of its own", () => {
    for (const slug of LINEUP) {
      const cut = cutoutOf(getGameBySlug(slug)!);
      expect(cut?.src).toBe(`${slug}/character`);
      expect(cut?.backdrop.src).toBe(`${slug}/backdrop`);
      expect(cut?.backdrop.width).toBeGreaterThan(1920);
    }
  });

  it("places the background, or the banner by its subject when there is no cutout", () => {
    expect(posterStyle(elden)).toMatchObject({ "--in-art": 0.5 });
    expect(posterStyle(elden)).not.toHaveProperty("--at");
    expect(posterStyle(elden, cutoutOf(elden))).toMatchObject({ "--at": "50% 0%" });
    expect(posterStyle(elden, cutoutOf(elden))).not.toHaveProperty("--in-art");
  });

  it("leaves other games and uploaded banners centred", () => {
    expect(posterStyle(getGameBySlug("hades")!)).toEqual({});
    const uploaded = { ...elden, heroUrl: "/media/games/x.jpg" };
    expect(posterStyle(uploaded)).not.toHaveProperty("--in-art");
  });

  it("only lists pictures whose files are there", () => {
    for (const { src, backdrop } of Object.values(cutouts)) {
      const files = [
        ...(["small", "large"] as const).map((size) => cutoutUrl(src, size)),
        ...backdrop.copies.map((width) => cutoutUrl(backdrop.src, width)),
      ];
      for (const url of files) {
        const file = `backend/src/main/resources/public${url}`;
        expect(existsSync(file), file).toBe(true);
      }
    }
  });
});

describe("the figures of the most reviewed games", () => {
  const list = Object.keys(figures).map((slug) => getGameBySlug(slug)!);

  it("belong to games in the catalog that aren't featured already, a hundred together", () => {
    expect(list.every(Boolean)).toBe(true);
    expect(list.filter((game) => cutoutOf(game))).toEqual([]);
    expect(list.length + LINEUP.length).toBeGreaterThanOrEqual(100);
  });

  it("have all their files", () => {
    for (const game of list) {
      const figure = figureOf(game)!;
      const files = figure.scene ? (["figure", "front", "behind"] as const) : (["figure"] as const);
      for (const file of files) {
        const url = figureUrl(figure, file);
        expect(existsSync(`backend/src/main/resources/public${url}`), url).toBe(true);
      }
    }
  });

  it("stand in front of the banner they came from, and never of an upload", () => {
    const knight = getGameBySlug("hollow-knight")!;
    expect(sceneStyle(sceneOf(knight)!)).toHaveProperty("--in-art");
    expect(sceneOf({ ...knight, heroUrl: "/media/games/x.jpg" })).toBeUndefined();
  });

  it("fill the row on the home page", () => {
    for (const slug of CAST) expect(figures).toHaveProperty(slug);
  });
});
