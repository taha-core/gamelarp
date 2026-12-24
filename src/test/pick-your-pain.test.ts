import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GAMES } from "@/data/catalog";
import { LINEUP } from "@/data/lineup";
import { BY_LEVEL, FEATURED, LEVELS, panelUrl } from "@/data/pain-levels";
import { SLAB, pull, rowLayout, slabAt, stackUp } from "@/lib/pain-row";

const PUBLIC = path.resolve("backend/src/main/resources/public");
const PLACES = [0, 1, 2, 3, 4];

describe("Pick your pain", () => {
  it("counts every game once, under its own level", () => {
    expect(BY_LEVEL).toHaveLength(LEVELS.length);
    expect(BY_LEVEL.flat()).toHaveLength(GAMES.length);
    BY_LEVEL.forEach((games, i) => expect(games.every((g) => g.pain === i + 1)).toBe(true));
  });

  it("shows games of its own level in each panel, and none of them anywhere else", () => {
    FEATURED.forEach((scenes, i) => {
      expect(scenes.length).toBeGreaterThanOrEqual(3);
      expect(scenes.every(({ game, at }) => game.pain === i + 1 && at > 0 && at < 1)).toBe(true);
    });
    const shown = [...FEATURED.flat().map(({ game }) => game.slug), ...LINEUP];
    expect(new Set(shown).size).toBe(shown.length);
  });

  it("has the scenery and the figures of every panel in each size", () => {
    const missing = FEATURED.flat()
      .flatMap(({ folder, widths }) =>
        widths.flatMap((w) => [panelUrl(folder!, "panel", w), panelUrl(folder!, "panel-front", w)]),
      )
      .filter((url) => !existsSync(path.join(PUBLIC, url)));
    expect(missing).toEqual([]);
  });

  it("gives the open panel 45% of the row and leaves no hole in it", () => {
    for (const open of PLACES) {
      for (const peek of [null, ...PLACES]) {
        const row = rowLayout(open, peek);
        expect(row[open]!.share).toBe(0.45);
        let end = 0;
        for (const { from, share } of row) {
          expect(from).toBeCloseTo(end);
          end = from + share;
        }
        expect(end).toBeCloseTo(1);
      }
    }
  });

  it("never lets a panel slip away from under the pointer that opens it", () => {
    for (const open of PLACES) {
      for (const at of PLACES.filter((i) => i !== open)) {
        const before = rowLayout(open)[at]!;
        for (const after of [rowLayout(at)[at]!, rowLayout(open, at)[at]!]) {
          expect(after.from).toBeLessThanOrEqual(before.from + 1e-9);
          expect(after.from + after.share).toBeGreaterThanOrEqual(
            before.from + before.share - 1e-9,
          );
        }
      }
    }
  });

  it("opens the G at the slab that is pointed at, and keeps that under the pointer", () => {
    for (const picked of PLACES) {
      for (const apart of [0, 0.5, 1]) {
        const heights = stackUp(picked, apart);
        heights.forEach((height, i) => {
          expect(height).toBeGreaterThan(i ? heights[i - 1]! + SLAB : 0);
          // Pointed at where it is drawn, it is picked, and still is when the stack has moved.
          const pointer = height + SLAB / 2;
          expect(slabAt(pointer, picked, apart)).toBe(i);
          expect(slabAt(pointer, i, apart)).toBe(i);
          expect(slabAt(pointer, i, 1)).toBe(i);
        });
      }
    }
    expect([slabAt(-20, 2, 1), slabAt(500, 2, 1)]).toEqual([0, 4]);
  });

  it("holds the handle of the meter on a level and hurries between two", () => {
    for (const level of [1, 2, 3, 4, 5]) expect(pull(level)).toBe(level);
    expect(Math.abs(pull(2.25) - 2)).toBeLessThan(0.12);
    expect(pull(2.5)).toBeCloseTo(2.5);
    expect([pull(-3), pull(9)]).toEqual([1, 5]);
    for (let at = 1; at < 5; at += 0.05) expect(pull(at + 0.05)).toBeGreaterThanOrEqual(pull(at));
  });
});
