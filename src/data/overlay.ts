import { early, pastCopies } from "@/lib/early";
import { API_ORIGIN } from "@/lib/mode";
import type { CatalogData, Game } from "./catalog";
import { askForArt } from "./opening";

/** What changed in the catalog since the site was built (GET /api/catalog). */
export interface Overlay {
  /** Changed and added games, whole. */
  games: Game[];
  /** Out of every list, but their pages still open for who played them. */
  archived: string[];
  /** Old addresses: "old-slug" → "slug". */
  moved: Record<string, string>;
  home: Partial<Pick<CatalogData, "featured" | "freshDrops" | "trending" | "hidden">> | null;
  announcement: { id: number; text: string; link: string | null } | null;
}

const NOTHING: Overlay = { games: [], archived: [], moved: {}, home: null, announcement: null };

askForArt();

/**
 * Waited for before anything that reads the catalog runs, so no part of the site has to know that
 * games can change. Without a server the catalog the site was built with still works.
 */
export const overlay: Overlay = {
  ...NOTHING,
  ...(await early<Partial<Overlay>>(pastCopies("/catalog"), (text) =>
    text.replaceAll('"/media/', `"${API_ORIGIN}/media/`),
  )),
};

/** The built-in catalog with the changes laid over it. */
export function layOver(base: CatalogData, { games, archived, moved, home }: Overlay) {
  const changed = new Map(games.map((game) => [game.slug, game]));
  const old = { ...base.moved, ...moved };
  const all = base.games
    .filter((game) => !(game.slug in old))
    .map((game) => changed.get(game.slug) ?? game);
  const known = new Set(all.map((game) => game.slug));
  all.push(...games.filter((game) => !known.has(game.slug)));

  const gone = new Set(archived);
  const live = new Set(all.map((game) => game.slug).filter((slug) => !gone.has(slug)));
  const findable = (slugs: readonly string[]) =>
    slugs.map((slug) => old[slug] ?? slug).filter((slug) => live.has(slug));
  const shown = all
    .filter((game) => live.has(game.slug))
    .map((game) =>
      game.related.every((slug) => live.has(slug))
        ? game
        : { ...game, related: findable(game.related) },
    );
  const featured = home?.featured ?? base.featured;
  const catalog: CatalogData = {
    ...base,
    ...(featured ? { featured: findable(featured) } : {}),
    hidden: home?.hidden ?? base.hidden ?? [],
    freshDrops: findable(home?.freshDrops ?? base.freshDrops),
    trending: findable(home?.trending ?? base.trending),
    quickPicks: base.quickPicks.map((group) => ({ ...group, games: findable(group.games) })),
    genres: base.genres.map((genre) => ({
      ...genre,
      count: shown.filter((game) => game.genres.includes(genre.slug)).length,
    })),
    games: shown,
  };
  return { catalog, archived: all.filter((game) => gone.has(game.slug)), moved: old };
}
