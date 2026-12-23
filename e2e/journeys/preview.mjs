// The browse-only site under /gamelarp/, as GitHub Pages serves it. Nothing here may call a server:
//   npx vite build --config scripts/pages.config.js
//   npx vite preview --config scripts/pages.config.js --port 4173 --host 127.0.0.1
//   node e2e/run.mjs http://127.0.0.1:4173/gamelarp preview
import { equal, ok } from "../players.mjs";

const OFF = "Accounts, reviews and messages are switched off here";

export default async function ({ page, step, site }) {
  const tab = await page();
  const phone = await page({ width: 390, height: 844, phone: true });
  const base = new URL(site).pathname;
  // Text that is still fading in counts as empty.
  const title = `document.querySelector("h1")?.innerText`;

  await step("direct links work, and again after a reload", async () => {
    for (const path of ["/", "/library?genre=all&pain=all&sort=featured", "/games/elden-ring"]) {
      await tab.goto(path);
      const first = await tab.until(title, `a title on ${path}`);
      await tab.eval("location.reload()");
      equal(await tab.until(`document.readyState === "complete" && ${title}`), first, path);
      ok((await tab.eval("location.pathname")).startsWith(base), "left the base path");
    }
  });
  await step("the library filters, sorts and finds without a server", async () => {
    await tab.goto("/library");
    equal(await tab.eval(`document.querySelector(".library-count b").innerText`), "300", "games");
    await tab.click("Most pain", ".filters");
    await tab.until(`location.search.includes("sort=")`);
    await tab.fill("Search the library", "fromsoftware");
    await tab.until(`document.querySelectorAll("[data-cards] > li").length > 1`);
    ok((await tab.text()).toLowerCase().includes("elden ring"), "a studio finds nothing");
  });
  await step("pictures of the first, a middle and the last game load", async () => {
    await tab.goto("/library?sort=az");
    while (await tab.has("Show ", "[aria-label=Games]")) {
      await tab.click("Show ", "[aria-label=Games]");
    }
    const loaded = await tab.eval(async () => {
      const cards = [...document.querySelectorAll("[data-cards] > li")];
      const result = [cards.length];
      for (const card of [cards[0], cards[Math.floor(cards.length / 2)], cards.at(-1)]) {
        card.scrollIntoView({ block: "center", behavior: "instant" });
        const img = card.querySelector("img");
        for (let i = 0; i < 50 && !img.naturalWidth; i++)
          await new Promise((r) => setTimeout(r, 100));
        result.push(img.naturalWidth > 100);
      }
      return result;
    });
    equal(loaded, [300, true, true, true], "cards and pictures");
  });
  await step("a game's gallery, genres, comparison and PC check work", async () => {
    await tab.goto("/games/elden-ring");
    await tab.click("Open Elden Ring screenshot 1 full size");
    await tab.see("1 of ");
    ok(
      await tab.eval(`document.querySelector("dialog[open] img").src.includes("${base}/images/")`),
    );
    await tab.press("Escape");
    await tab.until(`!document.querySelector("dialog[open]")`);
    await tab.click("Compare");
    await tab.see("Add a second game");
    await tab.goto("/next");
    await tab.see("games fit");
    await tab.goto("/games/elden-ring");
    await tab.eval(`document.querySelector('a[href="${base}/genres/action"]').click()`);
    await tab.until(`location.pathname === "${base}/genres/action"`);
  });
  await step("what needs a server says so before anybody types", async () => {
    for (const path of ["/games/elden-ring", "/review", "/contact", "/login"]) {
      await tab.goto(path);
      await tab.see(OFF);
      equal(await tab.eval(`document.querySelectorAll("main form").length`), 0, `forms on ${path}`);
      ok(!(await tab.text()).includes("Try again"), `a retry button on ${path}`);
    }
    await tab.goto("/games/elden-ring");
    await tab.click("Log in to track it");
    await tab.until(`location.search.includes("next=%2Fgames%2Felden-ring")`, "the way back");
  });
  await step("the phone menu, the theme and the Motion switch work", async () => {
    await phone.goto("/");
    await phone.click("Menu");
    await phone.until(`!!document.querySelector("dialog.menu-screen[open]")`);
    await phone.click("Library");
    await phone.until(`location.pathname === "${base}/library"`);
    ok(
      await phone.eval("document.documentElement.scrollWidth <= innerWidth"),
      "the page scrolls sideways",
    );
    const theme = `document.documentElement.dataset.theme ?? document.documentElement.className`;
    const before = await tab.eval(theme);
    await tab.eval(`document.querySelector(".nav-theme").click()`);
    await tab.until(`(${theme}) !== ${JSON.stringify(before)}`, "the theme to change");
    await tab.eval(`document.querySelector(".foot .switch").click()`);
    await tab.until(`!!document.querySelector("#main > *")`);
  });
  await step("nothing was sent anywhere", () => {
    const calls = [...tab.requests, ...phone.requests].filter(
      ({ verb, url }) => verb !== "GET" || new URL(url).pathname.includes("/api/"),
    );
    equal(
      calls.map(({ verb, url }) => `${verb} ${url}`),
      [],
      "requests to a server",
    );
  });
}
