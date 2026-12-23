// The logo, the gradient behind the page and the glass lens: that they run, tidy up and do without.
import { sleep } from "../browser.mjs";
import { equal, ok } from "../players.mjs";

/** Notes every WebGL context a page makes, so they can be counted and taken away. */
const COUNT = `
  window.contexts = [];
  for (const { prototype } of [HTMLCanvasElement, window.OffscreenCanvas].filter(Boolean)) {
    const original = prototype.getContext;
    prototype.getContext = function (type, ...more) {
      const context = original.call(this, type, ...more);
      if (context && /webgl/.test(type) && !contexts.includes(context)) contexts.push(context);
      return context;
    };
  }`;
const NO_WEBGL = `
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...more) {
    return /webgl/.test(type) ? null : original.call(this, type, ...more);
  };`;
const RUNNING = `!!document.querySelector(".wordmark canvas") &&
  !!document.querySelector(".backdrop[data-moving] canvas") &&
  document.querySelector(".dock-art").dataset.glass === "on"`;
const LIVE = `contexts.filter((context) => !context.isContextLost()).length`;

/** Which cover the picture inside the lens looks like most, going by its average colour. */
const IN_THE_LENS = `(() => {
  const average = (source, x, y, w, h) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 6, height: 9 });
    const pen = canvas.getContext("2d");
    pen.drawImage(source, x, y, w, h, 0, 0, 6, 9);
    return [...pen.getImageData(0, 0, 6, 9).data];
  };
  const glass = document.querySelector(".lens canvas");
  // The canvas is 20 pixels larger than the lens on every side, for its shadow.
  const seen = average(glass, 28, 28, glass.width - 56, glass.height - 56);
  const off = [...document.querySelectorAll(".dock-art > img")].map((img) =>
    average(img, 0, 0, img.naturalWidth, img.naturalHeight)
      .reduce((sum, value, i) => sum + Math.abs(value - seen[i]), 0));
  return off.indexOf(Math.min(...off));
})()`;

export default async function ({ page, step }) {
  const tab = await page();
  await tab.call("Page.addScriptToEvaluateOnNewDocument", { source: COUNT });
  await tab.goto("/");
  // The same question the site asks. A build server without a graphics chip gets the still version.
  const able = await tab.eval(`!!document.createElement("canvas")
    .getContext("webgl2", { failIfMajorPerformanceCaveat: true }) && navigator.hardwareConcurrency >= 4`);
  if (able) {
    await step("the logo, the gradient and the lens come on after the page", async () => {
      await tab.until(RUNNING, "all three effects", 25_000);
      await tab.click("Stop changing games");
    });
    await step(
      "the lens shows the cover it stands on, and the page takes its colours",
      async () => {
        const seen = new Set();
        for (const i of [2, 5, 0, 3]) {
          await tab.eval(`document.querySelectorAll(".thumb")[${i}].click()`);
          await tab.until(`document.querySelectorAll(".slide")[${i}].classList.contains("on")`);
          await sleep(500);
          equal(await tab.eval(IN_THE_LENS), i, "cover in the lens");
          seen.add(await tab.eval(`document.querySelector(".backdrop").style.cssText`));
        }
        equal(seen.size, 4, "palettes for four games");
      },
    );
    await step("going back and forth doesn't pile up canvases or contexts", async () => {
      const canvases = await tab.eval(`document.querySelectorAll("canvas").length`);
      for (let i = 0; i < 5; i++) {
        await tab.click("Library", ".nav");
        await tab.until(`location.pathname.endsWith("/library")`);
        await tab.click("GameLarp home", ".nav");
        await tab.until(`document.querySelector(".dock-art")?.dataset.glass === "on"`, "the lens");
      }
      equal(await tab.eval(`document.querySelectorAll("canvas").length`), canvases, "canvases");
      const live = await tab.eval(LIVE);
      ok(live <= 4, `${live} WebGL contexts are alive`); // one of them is this test's own
    });
    await step("the page works on when the browser takes WebGL away", async () => {
      tab.ignore.push(/WebGL context lost/i);
      await tab.eval(
        `contexts.forEach((context) => context.getExtension("WEBGL_lose_context")?.loseContext())`,
      );
      await sleep(400);
      await tab.eval(`document.querySelectorAll(".thumb")[1].click()`);
      await tab.until(`document.querySelectorAll(".slide")[1].classList.contains("on")`);
      ok(await tab.eval(`document.querySelector(".wordmark svg").checkVisibility()`), "no logo");
      await tab.click("Library", ".nav");
      await tab.until(`document.querySelectorAll(".gcard").length > 10`, "the library");
    });
  }
  await step("without WebGL there is a still logo, a gradient and a ring", async () => {
    const other = await page();
    await other.call("Page.addScriptToEvaluateOnNewDocument", { source: NO_WEBGL });
    await other.goto("/");
    await sleep(3000);
    await other.eval(`document.querySelectorAll(".thumb")[4].click()`);
    await other.until(`document.querySelectorAll(".slide")[4].classList.contains("on")`);
    const seen = await other.eval(`({
      logo: document.querySelector(".wordmark svg").getBoundingClientRect().width > 100,
      gradient: getComputedStyle(document.querySelector(".backdrop")).backgroundImage !== "none",
      ring: document.querySelector(".lens").checkVisibility(),
      canvases: document.querySelectorAll(".wordmark canvas, .backdrop canvas, .lens canvas").length,
      code: performance.getEntriesByType("resource")
        .filter(({ name }) => /BackdropScene|LogoMetal/.test(name)).length,
    })`);
    equal(seen, { logo: true, gradient: true, ring: true, canvases: 0, code: 0 });
  });
  await step("an unknown address has a plain page and not the dark stage of Home", async () => {
    for (const address of ["/nothing-here", "/games/nothing-here"]) {
      await tab.goto(address);
      await tab.until(
        `/not\\s*found/.test(document.querySelector("h1")?.textContent)`,
        "the title",
      );
      equal(await tab.eval(`document.querySelector(".backdrop").dataset.kind`), "band", address);
    }
  });
  await step("search opens and closes again and again, and hands the focus back", async () => {
    await tab.goto("/about");
    await tab.eval(`document.querySelector(".nav-search").focus()`);
    for (let i = 0; i < 6; i++) {
      await tab.press("/");
      await tab.until(`document.activeElement.matches("dialog[open] input")`, "the search box");
      await tab.press("Escape");
      await tab.until(`!document.querySelector("dialog")`, "search to close");
      ok(await tab.eval(`document.activeElement.matches(".nav-search")`), "the focus got lost");
    }
  });
}
