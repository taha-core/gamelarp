import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Plugin } from "vite";
import type { CatalogData, Game } from "../src/data/catalog";

/** The game pages' part of the catalog comes in this many files. */
const FILES = 32;
const LIST = "virtual:game-details";

type Details = Partial<Game>;

/**
 * Splits the catalog into what every page needs of every game and what only a game's own page, the
 * comparison, the PC filter and the suggestions read. The large banners of most games are on
 * Steam's servers; the lists get by with the small copy that is here.
 */
export function splitCatalog(whole: CatalogData, trailers: Record<string, Game["trailer"]>) {
  const files: Record<string, Details>[] = Array.from({ length: FILES }, () => ({}));
  const games = whole.games.map((game, i): Game => {
    const { description, officialUrl, reqMin, reqRec, ...rest } = game;
    // Not all of a Game, but the site treats it as one (see there).
    const light = rest as Game;
    const { screenshots, heroUrl, coverUrl, slug } = game;
    const away = heroUrl?.startsWith("https:");
    const trailer = trailers[slug];
    files[i % FILES]![slug] = {
      ...{ description, officialUrl, screenshots, reqMin, reqRec },
      ...(away ? { heroUrl } : {}),
      ...(trailer ? { trailer } : {}),
    };
    return {
      ...light,
      heroUrl: away ? coverUrl!.replace(/[^/]+$/, "hero-960.webp") : heroUrl,
      // Wide cards show the first one.
      screenshots: screenshots.slice(0, 1).filter((url) => url.startsWith("/")),
    };
  });
  const shots = whole.games.reduce((sum, game) => sum + game.screenshots.length, 0);
  return { light: { ...whole, shots, games }, files };
}

/**
 * Serves src/data/catalog.json without the details, and those as modules of their own that
 * src/data/details.ts asks for. `whole` leaves the catalog as it is, for the tests.
 */
export function gameDetails({ whole = false } = {}): Plugin {
  let base = "/";
  let root = "";
  let split: Promise<ReturnType<typeof splitCatalog>> | undefined;
  return {
    name: "game-details",
    enforce: "pre",
    configResolved(config) {
      ({ base, root } = config);
    },
    resolveId: (id) => (id.startsWith(LIST) ? `\0${id}` : undefined),
    async load(id) {
      const file = id.replaceAll("\\", "/").split("?")[0]!;
      const catalog = file.endsWith("/src/data/catalog.json");
      if (!id.startsWith(`\0${LIST}`) && (!catalog || whole)) return undefined;
      if (id === `\0${LIST}`) {
        const list = Array.from({ length: FILES }, (_, i) => `() => import("${LIST}/${i}")`);
        return `export default [${list.join(", ")}];`;
      }
      const read = async (name: string): Promise<unknown> =>
        JSON.parse(await readFile(path.join(root, `src/data/${name}.json`), "utf8"));
      split ??= Promise.all([read("catalog"), read("trailers")]).then(([games, trailers]) =>
        splitCatalog(games as CatalogData, trailers as Record<string, Game["trailer"]>),
      );
      const { light, files } = await split;
      const part = catalog ? light : files[Number(id.split("/").pop())];
      // The site can live under a folder (scripts/pages.config.js).
      const json = JSON.stringify(part).replaceAll('"/images/', `"${base}images/`);
      return catalog ? json : `export default ${json};`;
    },
  };
}
