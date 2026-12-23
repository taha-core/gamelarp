import { describe, expect, it } from "vitest";
import { CATALOG, GAMES, type Game } from "@/data/catalog";
import { layOver, type Overlay } from "@/data/overlay";
import { fromForm, slugOf, toForm } from "@/lib/game-form";

const changes = (some: Partial<Overlay>): Overlay => ({
  games: [],
  archived: [],
  moved: {},
  home: null,
  announcement: null,
  ...some,
});
const hades = GAMES.find((game) => game.slug === "hades")!;

describe("edits laid over the catalog", () => {
  it("changes nothing without edits", () => {
    const { catalog, archived } = layOver(CATALOG, changes({}));
    expect(catalog).toEqual(CATALOG);
    expect(archived).toEqual([]);
  });

  it("takes an archived game out of every list, but keeps it", () => {
    const { catalog, archived } = layOver(CATALOG, changes({ archived: ["elden-ring"] }));
    expect(catalog.games).toHaveLength(GAMES.length - 1);
    expect(archived.map((game) => game.slug)).toEqual(["elden-ring"]);
    const lists = [
      catalog.featured ?? [],
      catalog.freshDrops,
      catalog.trending,
      ...catalog.quickPicks.map((group) => group.games),
      ...catalog.games.map((game) => game.related),
    ];
    expect(lists.flat()).not.toContain("elden-ring");
    const action = (slugs: CatalogGenres) => slugs.find((genre) => genre.slug === "action")!.count;
    expect(action(catalog.genres)).toBe(action(CATALOG.genres) - 1);
  });

  it("follows a changed address, and adds and replaces games", () => {
    const { catalog, moved } = layOver(
      CATALOG,
      changes({
        games: [
          { ...hades, slug: "hades-one", title: "Hades, the first" },
          { ...hades, slug: "brand-new", title: "Brand new" },
        ],
        moved: { hades: "hades-one" },
      }),
    );
    const slugs = catalog.games.map((game) => game.slug);
    expect(slugs).toHaveLength(GAMES.length + 1);
    expect(slugs).not.toContain("hades");
    expect(moved["hades"]).toBe("hades-one");
    const near = GAMES.filter((game) => game.related.includes("hades"));
    expect(near.length).toBeGreaterThan(0);
    for (const { slug } of near) {
      if (slug === "hades") continue;
      expect(catalog.games.find((game) => game.slug === slug)!.related).toContain("hades-one");
    }
  });
});

type CatalogGenres = typeof CATALOG.genres;

describe("the game editor", () => {
  it("saves a game that nobody touched exactly as it was", () => {
    const shown = (game: Game | ReturnType<typeof fromForm>) =>
      Object.fromEntries(
        Object.entries(game).filter(
          // Those come from files of their own; the form writes them into the game.
          ([key, value]) =>
            !["facts", "aliases", "trailer"].includes(key) && value != null && value !== "",
        ),
      );
    for (const game of GAMES) {
      const saved = shown(fromForm(toForm(game), game.slug, game));
      const before = shown({ ...game, reqMin: game.reqMin ?? [], reqRec: game.reqRec ?? [] });
      expect(saved, game.slug).toEqual(before);
    }
  });

  it("makes addresses from titles", () => {
    expect(slugOf("Hades II: Director's Cut")).toBe("hades-ii-directors-cut");
    expect(slugOf("Pokémon – Été!")).toBe("pokemon-ete");
  });
});
