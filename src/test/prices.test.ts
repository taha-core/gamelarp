import { describe, expect, it } from "vitest";
import { sayPrice, showPrice, stepsOf, toPrices, type PricePoint } from "@/lib/prices";

const at = (day: number, price: number | null, available = true): PricePoint => ({
  price,
  regularPrice: 2499,
  kind: "PAID",
  available,
  seenAt: new Date(Date.UTC(2026, 0, day)).toISOString(),
});
const day = (n: number) => Date.UTC(2026, 0, n);

describe("the price line", () => {
  it("holds a price until the next change, and until the last look", () => {
    const steps = stepsOf([at(1, 2499), at(5, 1249), at(9, 2499)], day(1), day(20));
    expect(steps.map((s) => [s.price, s.from, s.to])).toEqual([
      [2499, day(1), day(5)],
      [1249, day(5), day(9)],
      [2499, day(9), day(20)],
    ]);
  });
  it("leaves a gap where the game wasn't sold or the price wasn't known", () => {
    const steps = stepsOf([at(1, 2499), at(5, null, false), at(9, 1999)], day(1), day(20));
    expect(steps.map((s) => s.price)).toEqual([2499, 1999]);
    expect(steps[1]!.from).toBe(day(9));
  });
  it("starts a shorter range with the price that was true then", () => {
    const steps = stepsOf([at(1, 2499), at(15, 1249)], day(10), day(20));
    expect(steps.map((s) => [s.price, s.from])).toEqual([
      [2499, day(10)],
      [1249, day(15)],
    ]);
  });
});

describe("prices in words", () => {
  const offer = { currency: "USD", digits: 2, available: true, kind: "PAID" as const, price: 1249 };
  it("never shows an unknown price as zero", () => {
    expect(sayPrice({ ...offer, price: null })).toBe("Not known");
    expect(sayPrice({ ...offer, price: null, available: false })).toBe("Not sold there now");
  });
  it("tells the kinds of free apart", () => {
    const free = (kind: "FREE_TO_PLAY" | "GIVEAWAY" | "FREE_NOW") =>
      sayPrice({ ...offer, price: 0, kind });
    expect(new Set([free("FREE_TO_PLAY"), free("GIVEAWAY"), free("FREE_NOW")]).size).toBe(3);
  });
  it("puts the point where the currency has it", () => {
    expect(showPrice(1249, { currency: "USD", digits: 2 })).toContain("12.49");
    expect(showPrice(1200, { currency: "JPY", digits: 0 })).toContain("1,200");
  });
  it("gives filters nothing while there are no prices", () => {
    expect(toPrices(undefined)).toBeUndefined();
  });
});
