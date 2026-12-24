// The figures cut out of the most reviewed games' art: on their pages, on the cards and on Home.
import { sleep } from "../browser.mjs";
import { equal, ok } from "../players.mjs";

const SCENE = `({
  figure: !!document.querySelector(".banner img.front")?.naturalWidth,
  behind: [...document.querySelectorAll(".banner-art img")]
    .some((img) => /half-life-2\\/behind/.test(img.currentSrc) && img.naturalWidth),
  banner: [...document.querySelectorAll(".banner-art img")]
    .some((img) => /hero-|library_hero/.test(img.currentSrc) && img.naturalWidth),
})`;

export default async function figures({ page, step }) {
  await step("a game's page has the figure in front of its banner", async () => {
    const tab = await page();
    await tab.goto("/games/half-life-2");
    await tab.until(`(${SCENE}).figure && (${SCENE}).behind`, "both layers");
    equal(await tab.eval(`document.querySelector("h1").innerText.length > 0`), true, "title");
  });
  await step("without its files the page shows the banner as it was", async () => {
    for (const layer of ["front", "behind"]) {
      const tab = await page();
      await tab.call("Network.setBlockedURLs", { urls: [`*half-life-2/${layer}*`] });
      await tab.goto("/games/half-life-2");
      await tab.until(`(${SCENE}).banner && !document.querySelector(".banner .front")`, layer);
    }
  });
  await step("a banner that Steam doesn't deliver is the small one from here", async () => {
    const tab = await page();
    await tab.call("Network.setBlockedURLs", { urls: ["*steamstatic*"] });
    await tab.goto("/games/zenless-zone-zero");
    await tab.until(
      `[...document.querySelectorAll(".banner-art img")]
        .some((img) => img.src.endsWith("/zenless-zone-zero/hero-960.webp") && img.naturalWidth)`,
      "the small banner",
    );
  });
  await step("on a card the figure steps forward under the pointer", async () => {
    const tab = await page();
    await tab.goto("/library?q=half-life+2");
    const card = `document.querySelector("[data-cards] article:has(a[href$='/games/half-life-2'])")`;
    await tab.until(`!!${card}`);
    const at = await tab.eval(`(() => {
      ${card}.scrollIntoView({ block: "center", behavior: "instant" });
      const { left, top, width, height } = ${card}.getBoundingClientRect();
      return { x: left + width / 2, y: top + height / 2 };
    })()`);
    equal(await tab.eval(`!!${card}.querySelector(".character")`), false, "before");
    await tab.call("Input.dispatchMouseEvent", { type: "mouseMoved", ...at });
    await tab.until(`${card}.querySelector(".character img")?.naturalWidth`, "the figure");
  });
  await step("the row on Home walks past while scrolling, and Tab brings everyone in", async () => {
    const tab = await page();
    await tab.goto("/");
    const x = `new DOMMatrix(getComputedStyle(document.querySelector(".cast-row")).transform).e`;
    const scroll = (block) =>
      tab.eval(
        `document.querySelector(".cast").scrollIntoView({ block: "${block}", behavior: "instant" })`,
      );
    await scroll("end");
    await sleep(1500);
    const before = await tab.eval(x);
    await scroll("start");
    await sleep(1500);
    ok((await tab.eval(x)) < before - 100, "the row stands still");
    const last = `document.querySelector(".cast-row li:last-child a")`;
    await tab.eval(`${last}.focus({ preventScroll: true })`);
    await tab.until(
      `(() => { const { left, right } = ${last}.getBoundingClientRect();
        return left >= -2 && right <= innerWidth + 2; })()`,
      "the last one on screen",
    );
    const name = await tab.eval(`${last}.innerText.trim()`);
    await tab.press("Enter");
    await tab.until(`location.pathname.startsWith("/games/")`);
    await tab.see(name);
  });
  await step("on a phone the row can be swiped and nothing is wider than the page", async () => {
    const phone = await page({ width: 390, height: 844, phone: true });
    await phone.goto("/");
    const size = await phone.eval(`(() => {
      const row = document.querySelector(".cast-row");
      return { row: row.scrollWidth > row.clientWidth, page: document.documentElement.scrollWidth };
    })()`);
    equal(size, { row: true, page: 390 });
  });
}
