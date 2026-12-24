// The home page below and without its effects: the pain stacks under a finger and under the arrow
// keys, the shortcut to the quick picks, and a first game that doesn't wait for anything.
import { sleep } from "../browser.mjs";
import { equal, ok } from "../players.mjs";

const PHONE = { width: 390, height: 844, phone: true };

export default async function ({ page, step }) {
  const phone = await page(PHONE);
  await step("the pain stacks are five large links with a number", async () => {
    await phone.goto("/");
    const links = await phone.eval(`[...document.querySelectorAll(".levels a")].map((a) => {
      const { width, height } = a.getBoundingClientRect();
      return { name: a.ariaLabel, text: a.innerText.replace(/\\s+/g, " ").trim(), width, height };
    })`);
    equal(links.length, 5, "links");
    for (const [i, { name, text, width, height }] of links.entries()) {
      ok(width >= 44 && height >= 44, `level ${i + 1} is ${width} by ${height}`);
      ok(text.startsWith(`Level ${i + 1}`), `level ${i + 1} says ${text}`);
      equal(text.replace(" ", "_").replace(" ", ", ").replace("_", " "), name, "text and name");
    }
    const images = await phone.eval(`document.querySelectorAll(".levels img").length`);
    ok(images <= 45, `${images} images`);
    await phone.click("Level 4, ");
    await phone.until(`location.search.includes("level=4")`);
    equal(
      `Level 4, ${await phone.eval(`document.querySelector(".library-count b").innerText`)} games`,
      links[3].name,
    );
  });
  await step("Quick picks is one tap from the first game", async () => {
    await phone.goto("/");
    await phone.click("Quick picks");
    await phone.until(`document.activeElement.id === "picks"`, "the focus to move along");
    const top = `document.querySelector("#picks").getBoundingClientRect().top`;
    await phone.until(`${top} > 0 && ${top} < 200`, "the section to come up");
    await sleep(600);
    const at = await phone.eval(top);
    const nav = await phone.eval(`document.querySelector(".nav").getBoundingClientRect().bottom`);
    ok(at >= nav, `the section starts at ${at}, under the menu that ends at ${nav}`);
    equal(await phone.eval(`document.querySelectorAll(".picks").length`), 1, "copies");
  });
  await step("without its effects the first screen still has everything", async () => {
    const bare = await page(PHONE);
    bare.ignore.push(/ERR_BLOCKED|Failed to (load|fetch)|dynamically imported/);
    await bare.call("Network.setBlockedURLs", {
      urls: ["*BackdropScene*", "*LogoMetal*", "*LiquidLogo*"],
    });
    await bare.goto("/");
    await bare.until(
      `[...document.querySelectorAll(".slide.on :is(h2, .btns a)"), document.querySelector(".stage-img.on img")]
        .every((el) => el?.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
          (el.tagName !== "IMG" || el.naturalWidth > 0))`,
      "title, art and button",
    );
    await bare.click("Show ", ".thumbs, .stage-nav");
    await sleep(1200);
    equal(await bare.eval(`document.querySelectorAll(".slide.on").length`), 1, "slides on");
  });
  await step("with a keyboard the covers are one stop, and arrows walk them", async () => {
    const tab = await page();
    await tab.goto("/");
    const stops = `[...document.querySelectorAll(".levels a")].filter((a) => a.tabIndex === 0)`;
    equal(await tab.eval(`${stops}.length`), 6, "Tab stops: five levels and one cover");
    const covers = `[...document.querySelectorAll(".levels li")].map((li) =>
      [...li.querySelectorAll("a:not(.level-link)")])`;
    // One cover stands for four games.
    const wanted = `[...document.querySelectorAll(".level-count b")]
      .reduce((sum, b) => sum + Math.ceil(Number(b.innerText) / 4), 0)`;
    equal(await tab.eval(`${covers}.flat().length`), await tab.eval(wanted), "covers");
    equal(await tab.eval(`${covers}.flat().filter((a) => !a.ariaLabel).length`), 0, "unnamed");
    await tab.eval(`${covers}[0][0].focus()`);
    const at = `(() => { const all = ${covers};
      const x = all.findIndex((l) => l.includes(document.activeElement));
      return [x, all[x]?.indexOf(document.activeElement)]; })()`;
    await tab.press("ArrowRight");
    equal(await tab.eval(at), [0, 1], "after the right arrow");
    await tab.press("ArrowLeft");
    equal(await tab.eval(at), [0, 0], "after the left arrow");
    await tab.press("ArrowRight");
    equal(await tab.eval(`${stops}.length`), 6, "Tab stops after walking");
    const name = await tab.eval("document.activeElement.ariaLabel");
    await tab.press("Enter");
    await tab.until(`location.pathname.startsWith("/games/")`);
    await tab.see(name);
  });
}
