import files from "virtual:game-details";
import { filedUnder, type Game } from "./catalog";
import rawCatalog from "./catalog.json";

/** Which file each game's details are in (scripts/split-catalog.ts). */
const FILE_OF: Record<string, number | undefined> = Object.fromEntries(
  rawCatalog.games.map(({ slug }, i) => [slug, i % files.length]),
);

/**
 * Fetches the description, store page, screenshots, requirements, large banner and trailer of these
 * games and puts them into the games themselves. Waited for before anything that shows them: the
 * catalog every page starts with comes without. A game that was changed on the site is already whole
 * and only gets the trailer it was built with, if it has none of its own.
 */
export async function loadDetails(games: readonly Game[]): Promise<void> {
  const missing = games.filter((game) => game.reqMin === undefined || !game.trailer);
  const wanted = new Set(missing.map(({ slug }) => filedUnder(FILE_OF, slug)));
  wanted.delete(undefined);
  const found: Record<string, Partial<Game> | undefined> = Object.assign(
    {},
    ...(await Promise.all([...wanted].map(async (i) => (await files[i!]!()).default))),
  );
  for (const game of missing) {
    const details = filedUnder(found, game.slug);
    if (!details) continue;
    if (game.reqMin === undefined) Object.assign(game, details);
    else if (details.trailer) game.trailer = details.trailer;
  }
}
