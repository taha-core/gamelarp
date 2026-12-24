// Browser tests against a running copy of GameLarp:
//   node e2e/run.mjs http://127.0.0.1:8090 [name of a journey ...]
// They register players and write data, so point them at a throwaway database, never at a real one.
// The preview journeys only read: node e2e/run.mjs http://127.0.0.1:4173/gamelarp preview
import { readdirSync } from "node:fs";
import { launch } from "./browser.mjs";

const [base = "", ...only] = process.argv.slice(2);
if (!/^https?:\/\//.test(base)) {
  console.error("Usage: node e2e/run.mjs <address> [journey ...]");
  process.exit(2);
}

const files = readdirSync(new URL("./journeys/", import.meta.url)).filter((f) =>
  f.endsWith(".mjs"),
);
const journeys = [];
for (const file of files) {
  const name = file.replace(".mjs", "");
  const wanted = only.length ? only.includes(name) : name !== "preview";
  if (wanted) journeys.push({ name, ...(await import(`./journeys/${file}`)) });
}

const browsers = {
  normal: await launch({ motion: true }),
  calm: await launch({ motion: false }),
};
const site = base.replace(/\/$/, "");
let failed = 0;
let passed = 0;

async function run({ name, default: journey, calm = false }) {
  const lines = [];
  const browser = calm ? browsers.calm : browsers.normal;
  const tabs = [];
  const page = async (options) => {
    const tab = await browser.page(options);
    tabs.push(tab);
    const goto = tab.goto;
    tab.goto = (path) => goto(path.startsWith("http") ? path : site + path);
    return tab;
  };
  /** One checked step. A failed step ends the journey: what follows depends on it. */
  const step = async (what, action) => {
    const start = Date.now();
    try {
      const note = await action();
      passed++;
      lines.push(`  ok    ${what}${typeof note === "string" ? ` (${note})` : ""}`);
      if (Date.now() - start > 8000) lines.push(`        took ${Date.now() - start} ms`);
    } catch (err) {
      failed++;
      lines.push(`  FAIL  ${what}\n        ${err.message.replace(/\n/g, "\n        ")}`);
      throw err;
    }
  };
  try {
    await journey({ page, step, site });
    await step("no errors in the console", () => {
      const errors = tabs.flatMap((tab) =>
        tab.errors.filter((line) => !tab.ignore.some((pattern) => pattern.test(line))),
      );
      if (errors.length) throw new Error([...new Set(errors)].slice(0, 8).join("\n"));
    });
  } catch (err) {
    if (!lines.some((line) => line.includes("FAIL"))) {
      failed++;
      lines.push(`  FAIL  ${err.stack}`);
    }
    if (process.env.E2E_SHOTS) {
      for (const [i, tab] of tabs.entries()) {
        await tab.shot(`${process.env.E2E_SHOTS}/fail-${name}-${i + 1}.jpg`).catch(() => {});
      }
    }
  }
  console.log(`${name}\n${lines.join("\n")}`);
  // An open page keeps moving, whether anybody looks or not, and slows down the journeys after it.
  await Promise.all(tabs.map((tab) => tab.close().catch(() => {})));
}

// Four at a time: each journey has its own cookies, so they don't get in each other's way.
const queue = [...journeys];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) await run(next);
  }),
);
await Promise.all([browsers.normal.close(), browsers.calm.close()]);
console.log(`\n${passed} steps passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
