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
  await step("the art doesn't follow the pointer", async () => {
    const at = `[".drift", ".slide.on .character"]
      .map((el) => getComputedStyle(document.querySelector(el)).transform).join()`;
    const before = await tab.eval(at);
    await tab.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1300, y: 90 });
    await sleep(500);
    equal(await tab.eval(at), before, "position of the art");
  });
}
