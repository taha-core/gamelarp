// The same scene for somebody who has motion switched off in their system.
import { sleep } from "../browser.mjs";
import { equal, ok } from "../players.mjs";

export const calm = true;

export default async function ({ page, step }) {
  const tab = await page();
  await step("the first slide is there at once and stays", async () => {
    await tab.goto("/");
    ok(!(await tab.has("Stop changing games")), "there is a pause button and nothing to pause");
    await sleep(7600);
    ok(await tab.eval(`document.querySelectorAll(".slide")[0].classList.contains("on")`), "moved");
  });
  await step("nothing moves, and every slide can still be picked", async () => {
    const count = await tab.eval(`document.querySelectorAll(".thumb").length`);
    for (let i = count - 1; i >= 0; i--) {
      await tab.eval(`document.querySelectorAll(".thumb")[${i}].click()`);
      await tab.until(`document.querySelectorAll(".slide")[${i}].classList.contains("on")`);
      // One-millisecond transitions may still be ending; a loop never would.
      await tab.until(
        `document.querySelector(".stage").getAnimations({ subtree: true })
          .every((a) => a.playState !== "running")`,
        `slide ${i + 1} to stand still`,
        3000,
      );
      const shown = await tab.eval(
        `[...document.querySelectorAll(".slide.on :is(h2, .slide-tag, .pain, .btns a, .character img)")]
          .every((el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }))`,
      );
      ok(shown, `part of slide ${i + 1} is hidden`);
    }
  });
  await step("Pick your pain answers at once", async () => {
    await tab.eval(`document.querySelector(".hurt").scrollIntoView({ behavior: "instant" })`);
    await tab.click("Level 4, ", ".hurt");
    await tab.until(
      `[...document.querySelectorAll('.hurt-cards .pain')].every((bar) => bar.dataset.pain === "4")`,
      "the cards of level 4",
    );
    ok(!(await tab.has("Stop changing games", ".hurt")), "a pause button with nothing to pause");
    equal(await tab.eval(`document.querySelectorAll(".hurt-air canvas").length`), 0, "moving air");
    await tab.click("Test my luck");
    await tab.until(`document.querySelector(".luck[data-open] .pain").dataset.pain === "4"`);
    const all = `[...document.querySelectorAll(".luck :is(h3, dd, a, button, .luck-cover img)")]`;
    await tab.until(
      `${all}.every((el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }))`,
      "the drawn game",
    );
    await tab.press("Escape");
    await tab.until(`!document.querySelector(".luck")`, "the panels to come back");
    await tab.eval("scrollTo(0, 0)");
  });
  await step("the art doesn't follow the pointer", async () => {
    const at = `[".drift", ".slide.on .character"]
      .map((el) => getComputedStyle(document.querySelector(el)).transform).join()`;
    const before = await tab.eval(at);
    await tab.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1300, y: 90 });
    await sleep(500);
    equal(await tab.eval(at), before, "position of the art");
  });
}
