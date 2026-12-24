// The home page without its effects: the shortcut to the quick picks, and a first game that doesn't
// wait for anything. Pick your pain has a journey of its own (pain.mjs).
import { sleep } from "../browser.mjs";
import { equal, ok } from "../players.mjs";

const PHONE = { width: 390, height: 844, phone: true };

export default async function ({ page, step }) {
  const phone = await page(PHONE);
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
      urls: ["*BackdropScene*", "*LogoMetal*", "*LiquidLogo*", "*PainAir*", "*ShaderLight*"],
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
}
