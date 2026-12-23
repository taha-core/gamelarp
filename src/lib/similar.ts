import { GAMES, resolveGames, timeSinkHours, type Game } from "@/data/catalog";

/** The games the catalog links to this one, then others like it, as many as asked for. */
export function similarGames(game: Game, count: number): Game[] {
  const linked = resolveGames(game.related);
  const known = new Set([game.slug, ...linked.map((g) => g.slug)]);
  const hours = timeSinkHours(game);
  const alike = GAMES.filter((g) => !known.has(g.slug))
    .map((other) => {
      const shared = other.genres.filter((g) => game.genres.includes(g)).length;
      const all = new Set([...other.genres, ...game.genres]).size;
      const time = Math.abs(Math.log2((timeSinkHours(other) + 1) / (hours + 1)));
      return {
        other,
        points:
          (shared / all) * 4 -
          Math.abs(other.pain - game.pain) * 0.6 -
          time * 0.4 +
          (other.developer === game.developer ? 1.5 : 0) +
          (other.related.includes(game.slug) ? 2 : 0),
      };
    })
    .sort((a, b) => b.points - a.points);
  return [...linked, ...alike.map((a) => a.other)].slice(0, Math.max(count, linked.length));
}
