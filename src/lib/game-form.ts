import { aliasesOf, filedUnder, type Game, type GenreSlug } from "@/data/catalog";
import { factsOf, type PlayMode } from "@/data/facts";
import rawTrailers from "@/data/trailers.json";

/** A game as the admin form holds it: everything typed is text, lists are one item per line. */
export interface GameForm {
  title: string;
  year: string;
  released: string;
  genres: GenreSlug[];
  tagline: string;
  description: string;
  hours: string;
  fullHours: string;
  pain: string;
  players: string;
  modes: PlayMode[];
  pad: "" | "full" | "some";
  cross: boolean;
  developer: string;
  publisher: string;
  platforms: string;
  officialUrl: string;
  app: string;
  edition: string;
  addons: string;
  dlc: string;
  aliases: string;
  related: string[];
  coverUrl: string;
  heroUrl: string;
  screenshots: string[];
  reqMin: string;
  reqRec: string;
  trailerName: string;
  trailerUrl: string;
  /** The IGDB page some of it came from. */
  igdb: string;
}

const number = (text: string) => (text.trim() === "" ? null : Number(text));
const lines = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
const digits = (text: string | undefined) => /\d+/.exec(text ?? "")?.[0] ?? "";

export function toForm(game: Game | null): GameForm {
  const facts = game ? factsOf(game) : undefined;
  const trailers = rawTrailers as Record<string, { name: string; hls: string }>;
  const trailer = game ? (game.trailer ?? filedUnder(trailers, game.slug)) : undefined;
  return {
    title: game?.title ?? "",
    year: String(game?.year ?? new Date().getFullYear()),
    released: facts?.released ?? "",
    genres: game?.genres ?? [],
    tagline: game?.tagline ?? "",
    description: game?.description ?? "",
    hours: digits(game?.timeSink),
    fullHours: digits(game?.fullTime),
    pain: String(game?.pain ?? 3),
    players: game?.players ?? "",
    modes: facts?.modes ?? [],
    pad: facts?.pad ?? "",
    cross: facts?.cross ?? false,
    developer: game?.developer ?? "",
    publisher: game?.publisher ?? "",
    platforms: game?.platforms ?? "",
    officialUrl: game?.officialUrl ?? "",
    app: String(facts?.app ?? ""),
    edition: facts?.edition ?? "",
    addons: facts?.addons?.join("\n") ?? "",
    dlc: String(facts?.dlc ?? 0),
    aliases: game ? aliasesOf(game).join("\n") : "",
    related: game?.related ?? [],
    coverUrl: game?.coverUrl ?? "",
    heroUrl: game?.heroUrl ?? "",
    screenshots: game?.screenshots ?? [],
    reqMin: game?.reqMin?.join("\n") ?? "",
    reqRec: game?.reqRec?.join("\n") ?? "",
    trailerName: trailer?.name ?? "",
    trailerUrl: trailer?.hls ?? "",
    igdb: game?.igdb ?? "",
  };
}

/** What the server checks and stores. `before` keeps the two fields the form doesn't show. */
export function fromForm(form: GameForm, slug: string, before: Game | null) {
  const pain = Number(form.pain);
  const app = number(form.app);
  return {
    slug,
    title: form.title.trim(),
    year: Number(form.year),
    genres: form.genres,
    tagline: form.tagline.trim(),
    description: form.description.trim(),
    timeSink: form.hours.trim() ? `~${form.hours.trim()}h` : "",
    ...(form.fullHours.trim() ? { fullTime: `~${form.fullHours.trim()}h` } : {}),
    pain,
    painBucket: pain <= 2 ? "chill" : pain === 3 ? "mid" : "hard",
    players: form.players.trim(),
    developer: form.developer.trim(),
    publisher: form.publisher.trim() || null,
    platforms: form.platforms.trim(),
    officialUrl: form.officialUrl.trim() || null,
    coverUrl: form.coverUrl || null,
    heroUrl: form.heroUrl || null,
    screenshots: form.screenshots,
    hue: before?.hue ?? null,
    artEmoji: before?.artEmoji ?? null,
    reqMin: lines(form.reqMin),
    reqRec: lines(form.reqRec),
    related: form.related,
    aliases: lines(form.aliases),
    facts: {
      ...(app === null ? {} : { app }),
      ...(form.edition.trim() ? { edition: form.edition.trim() } : {}),
      ...(form.released ? { released: form.released } : {}),
      modes: form.modes,
      ...(form.pad ? { pad: form.pad } : {}),
      ...(form.cross ? { cross: true as const } : {}),
      dlc: number(form.dlc) ?? 0,
      ...(form.addons.trim() ? { addons: lines(form.addons) } : {}),
    },
    ...(form.igdb ? { igdb: form.igdb } : {}),
    ...(form.trailerUrl.trim()
      ? { trailer: { name: form.trailerName.trim(), hls: form.trailerUrl.trim() } }
      : {}),
  };
}

/** "Hades II: Director's Cut" → "hades-ii-directors-cut" */
export const slugOf = (title: string) =>
  title
    .normalize("NFD")
    .toLowerCase()
    .replace(/[\p{M}'’]/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
