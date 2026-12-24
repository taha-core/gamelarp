// Makes the WebP copies of the game art and src/data/art.json (the page colour per game, taken
// from its own banner). The original JPGs are only read; a game that
// came as WebP already has its copies. Needs ffmpeg on the PATH.
// It also makes the scenes of the featured games from the masters in art/<slug>/: character.png and
// backdrop.jpg (see docs/character-art.md). It cuts off the figure's empty margins, writes WebP
// copies of both next to the game's other pictures and lists them in src/data/cutouts.json.
// Run it again after adding a game or a character:  node scripts/make-art.mjs
import { execFile } from "node:child_process";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const root = path.resolve(import.meta.dirname, "..");
const images = path.join(root, "backend/src/main/resources/public/images");
const masters = path.join(root, "art");

const COPIES = [
  { from: "cover.jpg", to: "cover-120.webp", width: 120 },
  { from: "cover.jpg", to: "cover-360.webp", width: 360 },
  { from: "hero.jpg", to: "hero-960.webp", width: 960 },
  { from: "hero.jpg", to: "hero-1920.webp", width: 1920 },
  { from: "screenshot-01.jpg", to: "screenshot-01-800.webp", width: 800 },
];

async function pixels(file, filter, format = "rgb24") {
  const args = ["-v", "error", "-i", file, "-vf", filter];
  const options = { encoding: "buffer", maxBuffer: 1 << 26 };
  const { stdout } = await run(
    "ffmpeg",
    [...args, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", format, "-"],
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
  const webp = ["hero-1920.webp", "hero-960.webp"].map((file) => path.join(dir, file));
  const hero = [jpg, ...webp].find((file) => existsSync(file));
  const px = await pixels(hero, "crop=iw:ih/6:0:ih*5/6,scale=1:1:flags=area");
  const [h, s] = toHsl(px[0], px[1], px[2]);
  const warmth = Math.abs(((h - 215 + 540) % 360) - 180) / 180;
  return `hsl(${Math.round(226 + warmth * 40)} ${Math.round(44 + Math.min(s, 0.5) * 28)}% 13%)`;
}

async function dimensions(file) {
  const { stdout } = await run("ffprobe", [
    ...["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height"],
    ...["-of", "csv=p=0", file],
  ]);
  return stdout.trim().split(",").map(Number);
}

/** Where the picture isn't transparent, or a reason why it can't stand in front of a title. */
async function silhouette(file) {
  const [width, height] = await dimensions(file);
  const alpha = await pixels(file, "format=rgba,alphaextract,format=gray", "gray");
  const seen = (x, y) => alpha[y * width + x] > 8;
  if (seen(0, 0) || seen(width - 1, 0)) {
    throw new Error("its upper corners aren't transparent, so it still has a background");
  }
  const box = { left: width, top: height, right: -1, bottom: -1 };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!seen(x, y)) continue;
      box.left = Math.min(box.left, x);
      box.right = Math.max(box.right, x);
      box.top = Math.min(box.top, y);
      box.bottom = Math.max(box.bottom, y);
    }
  }
  if (box.right < 0) throw new Error("it is empty");
  return { width, height, ...box };
}

/** The copies of a background. None is larger than its master. */
async function backdrop(slug) {
  const file = path.join(masters, slug, "backdrop.jpg");
  const [width, height] = await dimensions(file);
  const copies = [1280, 2560].filter((w) => w < width * 0.9).concat(width);
  for (const w of copies) {
    await run("ffmpeg", [
      ...["-v", "error", "-y", "-i", file, "-vf", `scale=${w}:-2:flags=lanczos`],
      ...["-c:v", "libwebp", "-quality", "82", path.join(images, slug, `backdrop-${w}.webp`)],
    ]);
  }
  return { src: `${slug}/backdrop`, width, height, copies };
}

/** The copies of a game's character and its loose parts, all cut to the same frame. */
async function character(slug) {
  const dir = path.join(masters, slug);
  const files = readdirSync(dir).filter((file) => /^character(-[a-z]+)?\.png$/.test(file));
  if (!files.includes("character.png")) throw new Error("there is no character.png");
  const parts = await Promise.all(files.map((file) => silhouette(path.join(dir, file))));
  const [{ width: canvas, height: tall }] = parts;
  if (parts.some((part) => part.width !== canvas || part.height !== tall)) {
    throw new Error("its loose parts aren't drawn on the same canvas");
  }
  const left = Math.min(...parts.map((part) => part.left));
  const top = Math.min(...parts.map((part) => part.top));
  const w = Math.max(...parts.map((part) => part.right)) + 1 - left;
  const h = Math.max(...parts.map((part) => part.bottom)) + 1 - top;
  // The small one is as tall as the figure on a 1080p screen; the large one is for sharper screens.
  const tallOf = { large: Math.min(h, 1800), small: Math.min(Math.round(h * 0.6), 920) };
  const wideOf = (size) => Math.round((w / h) * tallOf[size]);
  for (const file of files) {
    for (const size of ["large", "small"]) {
      const scale = `scale=${wideOf(size)}:${tallOf[size]}:flags=lanczos`;
      const args = ["-v", "error", "-y", "-i", path.join(dir, file)];
      const copy = path.join(images, slug, file.replace(".png", `-${size}.webp`));
      await run("ffmpeg", [
        ...[...args, "-vf", `format=rgba,crop=${w}:${h}:${left}:${top},${scale}`],
        ...["-c:v", "libwebp", "-pix_fmt", "yuva420p", "-quality", "88", copy],
      ]);
    }
  }
  const layers = files.filter((f) => f !== "character.png").map((f) => f.slice(10, -4));
  return {
    src: `${slug}/character`,
    ...{ width: wideOf("large"), height: tallOf.large, small: wideOf("small"), layers },
    backdrop: await backdrop(slug),
  };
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
        // Most games have their large pictures on Steam's servers, and no original here.
        if (existsSync(out) || !existsSync(path.join(dir, from))) continue;
        const args = ["-v", "error", "-i", path.join(dir, from), "-vf", `scale=${width}:-2`];
        await run("ffmpeg", [...args, "-c:v", "libwebp", "-quality", "77", out]);
      }
    }
  }),
);
const sorted = Object.fromEntries(slugs.map((slug) => [slug, art[slug]]));
writeFileSync(path.join(root, "src/data/art.json"), `${JSON.stringify(sorted, null, 2)}\n`);

const cutouts = {};
for (const slug of readdirSync(masters).sort()) {
  try {
    cutouts[slug] = await character(slug);
  } catch (err) {
    console.error(`art/${slug} is left out: ${err.message}`);
    process.exitCode = 1;
  }
}
writeFileSync(path.join(root, "src/data/cutouts.json"), `${JSON.stringify(cutouts, null, 2)}\n`);
console.log(`${slugs.length} games done, ${Object.keys(cutouts).length} with a scene`);
