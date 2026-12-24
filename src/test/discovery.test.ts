import { describe, expect, it } from "vitest";
import {
  GAMES,
  closestTitle,
  gamesByPain,
  getGameBySlug,
  searchGames,
  timeSinkHours,
} from "@/data/catalog";
import { factsOf, modesOf, platformsOf } from "@/data/facts";
import { TIME_BANDS, chipsFor, filterLibrary, sortsFor } from "@/lib/filters";
import { EMPTY_PC, checkPc, findParts, type Pc } from "@/lib/hardware";
import { SORTS, cleanLibrarySearch, NO_FILTERS } from "@/lib/library-search";
import { similarGames } from "@/lib/similar";

const first = (query: string) => searchGames(query)[0]?.slug;

describe("search", () => {
  it("knows other names", () => {
    expect(first("rdr2")).toBe("red-dead-redemption-2");
    expect(first("GTA 5")).toBe("grand-theft-auto-v");
    expect(first("bg3")).toBe("baldurs-gate-3");
  });
  it("puts the exact title before longer ones", () => {
    expect(
      searchGames("elden ring")
        .map((g) => g.slug)
        .slice(0, 2),
    ).toEqual(["elden-ring", "elden-ring-nightreign"]);
  });
  it("offers the closest title for a typo, and nothing for nonsense", () => {
    expect(closestTitle("eldn ring")?.slug).toBe("elden-ring");
    expect(closestTitle("hadse")).toBeUndefined();
    expect(closestTitle("qqqqqqq")).toBeUndefined();
  });
});

describe("library address", () => {
  it("keeps the addresses people already have", () => {
    const old = cleanLibrarySearch({ genre: "racing", pain: "chill", sort: "az", q: "mario" });
    expect(old).toMatchObject({ genre: "racing", pain: "chill", sort: "az", q: "mario" });
    expect(cleanLibrarySearch({ genre: "all", pain: "all", sort: "featured" })).toEqual(
      expect.objectContaining(NO_FILTERS),
    );
  });
  it("leaves out what makes no sense", () => {
    const clean = cleanLibrarySearch({ genre: "x", platform: "toaster", from: "abc", rating: 9 });
    expect(Object.values(clean).filter((v) => v !== undefined)).toEqual(["all", "all", "featured"]);
  });
});

describe("filters", () => {
  const filter = (patch: Record<string, unknown>) => filterLibrary(cleanLibrarySearch(patch));
  it("covers the whole catalog without filters, in the featured order", () => {
    expect(filter({})).toEqual(GAMES);
  });
  it("combines", () => {
    const games = filter({ genre: "rpg", platform: "switch", mode: "coop", from: 2015 });
    expect(games.length).toBeGreaterThan(0);
    for (const game of games) {
      expect(game.genres).toContain("rpg");
      expect(platformsOf(game)).toContain("switch");
      expect(modesOf(game)).toContain("coop");
      expect(game.year).toBeGreaterThanOrEqual(2015);
    }
  });
  it("lists exactly the games of a column of the pain wall", () => {
    gamesByPain().forEach((games, i) => {
      const listed = filter({ level: i + 1 });
      expect(listed.map((g) => g.slug).sort()).toEqual(games.map((g) => g.slug).sort());
    });
    expect(filter({ level: 9 })).toEqual(GAMES);
  });
  it("only calls it crossplay when the store says so", () => {
    for (const game of filter({ cross: true })) expect(factsOf(game)?.cross).toBe(true);
  });
  it("puts games without a rating or price last, not first", () => {
    const search = cleanLibrarySearch({ sort: "rating" });
    const ratings = { hades: { average: 4.5, count: 2 }, celeste: { average: 5, count: 1 } };
    expect(
      filterLibrary(search, { ratings })
        .slice(0, 2)
        .map((g) => g.slug),
    ).toEqual(["celeste", "hades"]);
    const prices = { hades: { amount: 999, free: false, cut: 20 } };
    expect(filterLibrary({ ...search, sort: "price" }, { prices })[0]?.slug).toBe("hades");
    expect(filterLibrary({ ...search, price: "free" }, { prices })).toEqual([]);
  });
  it("names every filter that is on, with a way to switch it off", () => {
    const search = cleanLibrarySearch({ genre: "indie", time: "evening", from: 2020, pad: true });
    const chips = chipsFor(search);
    expect(chips.map((c) => c.label)).toEqual([
      "Indie",
      "Full controller support",
      "Under 10h",
      "2020 and later",
    ]);
    const off = chips.reduce((s, chip) => ({ ...s, ...chip.off }), search);
    expect(chipsFor(off)).toEqual([]);
  });
});

describe("time to finish", () => {
  const bands = (hours: number) =>
    Object.values(TIME_BANDS)
      .filter((band) => band.fits(hours))
      .map((band) => band.label);
  it.each([
    [1, "Under 10h"],
    [9, "Under 10h"],
    [10, "10–24h"],
    [11, "10–24h"],
    [24, "10–24h"],
    [25, "25–59h"],
    [26, "25–59h"],
    [59, "25–59h"],
    [60, "60h+"],
    [61, "60h+"],
  ])("puts %i hours in one range, the one that says so", (hours, label) => {
    expect(bands(hours)).toEqual([label]);
  });
  it("puts every game in exactly one range", () => {
    for (const game of GAMES) expect(bands(timeSinkHours(game)), game.slug).toHaveLength(1);
  });
  it("leaves a game without a known length out of all of them, and last when sorted", () => {
    expect(bands(timeSinkHours({ ...GAMES[0]!, timeSink: "" }))).toEqual([]);
    const game = getGameBySlug("hades")!;
    const known = game.timeSink;
    game.timeSink = "";
    try {
      const sorted = filterLibrary(cleanLibrarySearch({ sort: "time" }));
      expect(sorted.at(-1)?.slug).toBe("hades");
      expect(sorted).toHaveLength(GAMES.length);
    } finally {
      game.timeSink = known;
    }
  });
  it("still reads the addresses from before, and tells Elden Ring from Nightreign", () => {
    const found = (time: string) =>
      filterLibrary(cleanLibrarySearch({ q: "Elden Ring", time })).map((g) => g.slug);
    expect(found("life")).toEqual(["elden-ring"]);
    expect(found("month")).toEqual([]);
    expect(found("week")).toEqual(["elden-ring-nightreign"]);
  });
});

describe("ways to sort", () => {
  const all = { ratings: {}, prices: {} };
  it("lists each once, and calls the first one what it does while searching", () => {
    expect(sortsFor(NO_FILTERS, all).map((s) => s.value)).toEqual([...SORTS]);
    expect(sortsFor(NO_FILTERS, all)[0]?.label).toBe("Featured");
    expect(sortsFor({ ...NO_FILTERS, q: "elden" }, all)[0]?.label).toBe("Best match");
  });
  it("offers what there is data for, and never hides the one that is on", () => {
    const values = (sort: "featured" | "price") =>
      sortsFor({ ...NO_FILTERS, sort }, {}).map((s) => s.value);
    expect(values("featured")).toEqual(["featured", "az", "newest", "pain", "time"]);
    expect(values("price")).toContain("price");
  });
});

describe("similar games", () => {
  it("starts with the catalog's own links and never lists the game itself", () => {
    const game = getGameBySlug("elden-ring")!;
    const slugs = similarGames(game, 8).map((g) => g.slug);
    expect(slugs.slice(0, game.related.length)).toEqual(game.related);
    expect(slugs).not.toContain("elden-ring");
    expect(new Set(slugs).size).toBe(8);
  });
});

describe("can my PC run it", () => {
  const pc: Pc = {
    os: "Windows 10",
    cpu: "Intel Core i5-8400",
    gpu: "NVIDIA GeForce GTX 1060 6GB",
    ramGb: 16,
    vramGb: 6,
    storageGb: 100,
  };
  const list = [
    "OS: Windows 10",
    "Processor: Intel Core i7-3770 / AMD FX-8350",
    "Memory: 8 GB RAM",
    "Graphics: NVIDIA GeForce GTX 770 2GB / AMD Radeon R9 280X 3GB",
    "Storage: 60 GB available space",
  ];
  const answers = (mine: Partial<Pc>, lines = list) =>
    Object.fromEntries(checkPc({ ...pc, ...mine }, lines)!.parts.map((p) => [p.part, p.answer]));

  it("reads the ways part names are written", () => {
    const names = (text: string, kind: "cpu" | "gpu") => findParts(text, kind).map((p) => p.name);
    expect(names("NVIDIA GTX1060 3GB or RX 580", "gpu")).toEqual(["gtx 1060", "rx 580"]);
    expect(names("GeForce® RTX™ 3060 Ti", "gpu")).toEqual(["rtx 3060 ti"]);
    expect(names("AMD Ryzen™ 5 3600X", "cpu")).toEqual(["ryzen 5 3600x"]);
    expect(names("NVIDIA 970 / Intel HD Graphics 4600", "gpu")).toEqual([
      "intel hd 4600",
      "gtx 970",
    ]);
    expect(names("Core2 Duo E6750", "cpu")).toEqual(["core 2 duo e6750"]);
  });
  it("answers per part", () => {
    expect(checkPc(pc, list)?.answer).toBe("ok");
    expect(answers({ gpu: "GeForce GT 1030" })["Graphics card"]).toBe("short");
    expect(answers({ ramGb: 4 })["Memory"]).toBe("short");
    expect(answers({ os: "Windows 7" })["System"]).toBe("short");
  });
  it("says it can't tell instead of guessing", () => {
    for (const gpu of ["GeForce GTX 1060 Mobile", "GeForce GTX 9999", "Radeon 780M", ""]) {
      expect(answers({ gpu })["Graphics card"], gpu).toBe("unknown");
    }
    expect(answers({ cpu: "Core i7-7700HQ" })["Processor"]).toBe("unknown");
    expect(checkPc({ ...pc, gpu: "Banana" }, list)?.answer).toBe("unknown");
    expect(checkPc(EMPTY_PC, list)?.answer).toBe("unknown");
    expect(checkPc(pc, null)).toBeNull();
  });
  it("calls close parts close", () => {
    const parts = checkPc({ ...pc, gpu: "GeForce GTX 1060" }, ["Graphics: GeForce GTX 980"]);
    expect(parts?.answer).toBe("close");
  });
  it("finds a part to compare for most games that list one", () => {
    const wanted = GAMES.filter((g) =>
      g.reqMin?.some((line) => /gtx|rtx|radeon|rx \d/i.test(line)),
    );
    const known = wanted.filter((g) => findParts(g.reqMin!.join(" "), "gpu").length > 0);
    // The rest ask for a whole series, or for cards from before 2010 that nobody has any more.
    expect(known.length / wanted.length).toBeGreaterThan(0.9);
  });
});
