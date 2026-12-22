// Makes the WebP copies of the game art and src/data/art.json (the page colour per game, taken
// from its own banner). The original JPGs are only read; a game that
// came as WebP already has its copies. Needs ffmpeg on the PATH.
// Run it again after adding a game:  node scripts/make-art.mjs
import { execFile } from "node:child_process";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const root = path.resolve(import.meta.dirname, "..");
const images = path.join(root, "backend/src/main/resources/public/images");

const COPIES = [
  { from: "cover.jpg", to: "cover-120.webp", width: 120 },
  { from: "cover.jpg", to: "cover-360.webp", width: 360 },
  { from: "hero.jpg", to: "hero-960.webp", width: 960 },
  { from: "hero.jpg", to: "hero-1920.webp", width: 1920 },
  { from: "screenshot-01.jpg", to: "screenshot-01-800.webp", width: 800 },
];

async function pixels(file, filter) {
  const args = ["-v", "error", "-i", file, "-vf", filter];
  const options = { encoding: "buffer", maxBuffer: 1 << 24 };
  const { stdout } = await run(
    "ffmpeg",
    [...args, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
    options,
  );
  return stdout;
}

function toHsl(r, g, b) {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const d = max - Math.min(R, G, B);
  const l = max - d / 2;
  if (!d) return [0, 0, l];
  const h = max === R ? ((G - B) / d + 6) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
}

/**
 * The colour along the bottom edge of the banner, folded into the site's blue-to-purple range:
 * the cooler the art, the bluer the page.
 */
async function floor(dir) {
  const jpg = path.join(dir, "hero.jpg");
  const hero = existsSync(jpg) ? jpg : path.join(dir, "hero-1920.webp");
  const px = await pixels(hero, "crop=iw:ih/6:0:ih*5/6,scale=1:1:flags=area");
  const [h, s] = toHsl(px[0], px[1], px[2]);
  const warmth = Math.abs(((h - 215 + 540) % 360) - 180) / 180;
  return `hsl(${Math.round(226 + warmth * 40)} ${Math.round(44 + Math.min(s, 0.5) * 28)}% 13%)`;
}

const slugs = readdirSync(images).sort();
const art = {};
const queue = [...slugs];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let slug = queue.shift(); slug; slug = queue.shift()) {
      const dir = path.join(images, slug);
      art[slug] = await floor(dir);
      for (const { from, to, width } of COPIES) {
        const out = path.join(dir, to);
        if (existsSync(out)) continue;
        const args = ["-v", "error", "-i", path.join(dir, from), "-vf", `scale=${width}:-2`];
        await run("ffmpeg", [...args, "-c:v", "libwebp", "-quality", "77", out]);
      }
    }
  }),
);
const sorted = Object.fromEntries(slugs.map((slug) => [slug, art[slug]]));
writeFileSync(path.join(root, "src/data/art.json"), `${JSON.stringify(sorted, null, 2)}\n`);
console.log(`${slugs.length} games done`);
