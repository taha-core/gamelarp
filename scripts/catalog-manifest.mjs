// Counts and checks the game catalog, and compares it with an earlier one.
//   node scripts/catalog-manifest.mjs                    checks src/data/catalog.json
//   node scripts/catalog-manifest.mjs --against 87d6164  also compares it with that git commit
//   node scripts/catalog-manifest.mjs --out file.json    also writes the full manifest
// Exits with 1 when a game, picture or link that the earlier catalog had is gone, or a file is missing.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

const HERO_WIDTHS = ["-1920.webp"];
const assets = (g) =>
  [g.coverUrl, g.heroUrl, ...g.screenshots].filter(Boolean).map((url) => url.split("?")[0]);

export function manifest(catalog, fileExists = () => true) {
  const slugs = catalog.games.map((g) => g.slug);
  const known = new Set(slugs);
  const refs = catalog.games.flatMap(assets);
  const genres = Object.fromEntries(
    catalog.genres.map((genre) => [
      genre.slug,
      {
        shown: genre.count,
        counted: catalog.games.filter((g) => g.genres.includes(genre.slug)).length,
      },
    ]),
  );
  const lists = { freshDrops: catalog.freshDrops, trending: catalog.trending };
  for (const pick of catalog.quickPicks) lists[pick.title] = pick.games;
  return {
    games: catalog.games.length,
    uniqueSlugs: known.size,
    uniqueTitles: new Set(catalog.games.map((g) => g.title)).size,
    duplicateSlugs: slugs.filter((s, i) => slugs.indexOf(s) !== i),
    screenshotReferences: catalog.games.reduce((n, g) => n + g.screenshots.length, 0),
    assetReferences: refs.length,
    distinctAssets: new Set(refs).size,
    onSteam: refs.filter((url) => url.startsWith("https:")).length,
    missingFiles: [...new Set(refs)].filter((url) => url.startsWith("/") && !fileExists(url)),
    missingWideBanners: catalog.games
      .filter((g) => g.heroUrl?.startsWith("/images/") && g.heroUrl.endsWith(".jpg"))
      .flatMap((g) => HERO_WIDTHS.map((w) => g.heroUrl.replace(/\.jpg$/, w)))
      .filter((url) => !fileExists(url)),
    brokenRelated: catalog.games.flatMap((g) =>
      g.related.filter((s) => !known.has(s)).map((s) => `${g.slug} -> ${s}`),
    ),
    brokenLists: Object.entries(lists).flatMap(([name, list]) =>
      list.filter((s) => !known.has(s)).map((s) => `${name} -> ${s}`),
    ),
    genres,
    pain: [1, 2, 3, 4, 5].map((n) => catalog.games.filter((g) => g.pain === n).length),
    withoutRequirements: catalog.games.filter((g) => !g.reqMin).map((g) => g.slug),
    minimumOnly: catalog.games.filter((g) => g.reqMin && !g.reqRec).length,
    withoutCover: catalog.games.filter((g) => !g.coverUrl).map((g) => g.slug),
    withoutBanner: catalog.games.filter((g) => !g.heroUrl).map((g) => g.slug),
    lists,
    order: slugs,
    entries: Object.fromEntries(catalog.games.map((g) => [g.slug, g])),
  };
}

export function compare(before, after) {
  const changes = {
    added: [],
    missing: [],
    moved: [],
    changedFields: [],
    lostScreenshots: [],
    listsChanged: [],
  };
  for (const slug of after.order) if (!before.entries[slug]) changes.added.push(slug);
  for (const [slug, old] of Object.entries(before.entries)) {
    const now = after.entries[slug];
    if (!now) {
      changes.missing.push(slug);
      continue;
    }
    // Only the fields the earlier catalog had: new fields are additions, not changes.
    for (const key of Object.keys(old)) {
      if (JSON.stringify(old[key]) !== JSON.stringify(now[key])) {
        changes.changedFields.push(`${slug}.${key}`);
      }
    }
    const lost = old.screenshots.filter((url) => !now.screenshots.includes(url));
    changes.lostScreenshots.push(...lost);
  }
  const kept = after.order.filter((s) => before.entries[s]);
  before.order
    .filter((s) => after.entries[s])
    .forEach((s, i) => {
      if (kept[i] !== s) changes.moved.push(s);
    });
  for (const [name, list] of Object.entries(before.lists)) {
    if (JSON.stringify(list) !== JSON.stringify(after.lists[name])) changes.listsChanged.push(name);
  }
  return changes;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = option("--catalog") ?? join(root, "src/data/catalog.json");
  const imageRoot = join(root, "backend/src/main/resources/public");
  const now = manifest(JSON.parse(readFileSync(file, "utf8")), (url) =>
    existsSync(join(imageRoot, url)),
  );
  const { order, entries, ...summary } = now;
  console.log(JSON.stringify(summary, null, 1));
  const out = option("--out");
  if (out) writeFileSync(out, JSON.stringify(now));

  let failed = now.missingFiles.length + now.duplicateSlugs.length + now.brokenRelated.length > 0;
  const ref = option("--against");
  if (ref) {
    const text = existsSync(ref)
      ? readFileSync(ref, "utf8")
      : execFileSync("git", ["show", `${ref}:src/data/catalog.json`], {
          cwd: root,
          encoding: "utf8",
          maxBuffer: 64 * 1024 * 1024,
        });
    const changes = compare(manifest(JSON.parse(text)), now);
    console.log(`Compared with ${ref}:`);
    console.log(JSON.stringify(changes, null, 1));
    failed ||= changes.missing.length + changes.lostScreenshots.length > 0;
  }
  process.exit(failed ? 1 : 0);
}
