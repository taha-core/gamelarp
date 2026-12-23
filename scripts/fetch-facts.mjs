// Refreshes src/data/facts.json and src/data/trailers.json from Steam's public store pages:
//   node scripts/fetch-facts.mjs [folder to keep the answers in]
// Only facts: release date, play modes, controller support, crossplay, number of add-ons, and the
// address of the official trailer. Descriptions, art and pain levels stay GameLarp's own.
// Steam allows about 200 of these requests in five minutes, so a full run takes ten.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const folder = process.argv[2] ?? "steam-cache";
mkdirSync(folder, { recursive: true });
const { games } = JSON.parse(readFileSync("src/data/catalog.json", "utf8"));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const plain = (text) =>
  text
    .normalize("NFD")
    .toLowerCase()
    .replace(/[\p{M}™®©'’.]/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

async function get(url) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(url).catch(() => null);
    if (res?.ok) return res.json();
    await sleep(res?.status === 429 || res?.status === 403 ? 60_000 : 3000);
  }
  return null;
}

/** The app on Steam: from the game's own link, or else an exact title match. Never a near match. */
async function appOf(game, known) {
  if (game.slug in known) return known[game.slug];
  const link = /store\.steampowered\.com\/app\/(\d+)/.exec(game.officialUrl ?? "");
  if (link) return Number(link[1]);
  const found = await get(
    `https://store.steampowered.com/api/storesearch/?l=english&cc=US&term=${encodeURIComponent(game.title)}`,
  );
  await sleep(700);
  return found?.items?.find((item) => plain(item.name) === plain(game.title))?.id ?? null;
}

/** Steam's category numbers, by what they mean here. */
const MODES = {
  solo: [2],
  coop: [38, 9],
  couch: [24, 37, 39],
  versus: [36, 47, 49],
};

const idsFile = `${folder}/ids.json`;
const ids = existsSync(idsFile) ? JSON.parse(readFileSync(idsFile, "utf8")) : {};
const facts = {};
const trailers = {};
for (const game of games) {
  const app = (ids[game.slug] = await appOf(game, ids));
  if (!app) {
    console.log(`not on Steam: ${game.slug}`);
    continue;
  }
  const file = `${folder}/${app}.json`;
  if (!existsSync(file)) {
    const page = await get(
      `https://store.steampowered.com/api/appdetails?appids=${app}&l=english&cc=US`,
    );
    await sleep(1550);
    if (!page?.[app]?.data) {
      console.log(`no answer: ${game.slug} (${app})`);
      continue;
    }
    writeFileSync(file, JSON.stringify(page[app].data));
  }
  const data = JSON.parse(readFileSync(file, "utf8"));
  const has = (id) => data.categories?.some((c) => c.id === id) ?? false;
  const date = new Date(`${data.release_date?.date} UTC`);
  const released = Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
  const edition = plain(data.name) === plain(game.title) ? null : data.name.replace(/[™®]/g, "");
  facts[game.slug] = {
    app,
    ...(edition ? { edition } : {}),
    // A later edition has its own date; the catalog's year then says more about the game.
    ...(released?.startsWith(String(game.year)) ? { released } : {}),
    modes: Object.keys(MODES).filter((mode) => MODES[mode].some(has)),
    ...(has(28) || data.controller_support === "full"
      ? { pad: "full" }
      : has(18)
        ? { pad: "some" }
        : {}),
    ...(has(27) ? { cross: true } : {}),
    dlc: Array.isArray(data.dlc) ? data.dlc.length : (data.dlc ?? 0),
  };
  const movie = data.movies?.find((m) => m.hls_h264);
  if (movie) trailers[game.slug] = { name: movie.name, hls: movie.hls_h264.replace(/\?.*/, "") };
}
writeFileSync(idsFile, JSON.stringify(ids, null, 1));
const updated = new Date().toISOString().slice(0, 10);
const save = (file, content) => writeFileSync(file, `${JSON.stringify(content, null, 1)}\n`);
save("src/data/facts.json", { source: "Steam", region: "US", updated, games: facts });
save("src/data/trailers.json", trailers);
console.log(`${Object.keys(facts).length} games, ${Object.keys(trailers).length} trailers`);
