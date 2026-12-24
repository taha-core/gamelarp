// The library on a phone: every filter in one sheet, and an address that brings them all back.
import { sleep } from "../browser.mjs";
import { equal, ok } from "../players.mjs";

const PHONE = { width: 390, height: 844, phone: true };
const SHEET = "dialog.drawer[open]";
const FOCUS = `document.activeElement.getAttribute("aria-label") ?? document.activeElement.innerText`;
const CARDS = `[...document.querySelectorAll("[data-cards] h3")].map((h) => h.innerText)`;
const COUNT = `document.querySelector(".library-count b").innerText`;
export default async function ({ page, step }) {
  const phone = await page(PHONE);
  await step("a new visitor picks Hardcore and Most pain without moving sideways", async () => {
    await phone.goto("/library");
    const before = await phone.eval("history.length");
    await phone.click("Filters");
    await phone.until(`!!document.querySelector("${SHEET}")`, "the sheet");
    equal(await phone.eval("history.length"), before, "history after opening the sheet");
    const wide = await phone.eval(
      `[...document.querySelectorAll("${SHEET} :is(button, select, input)")].filter((el) => {
        const { left, right } = el.getBoundingClientRect();
        return left < 0 || right > innerWidth;
      }).map((el) => el.innerText)`,
    );
    equal(wide, [], "controls past the edge of the screen");
    await phone.click("Hardcore", SHEET);
    await phone.click("Most pain", SHEET);
    await phone.until(
      `location.search.includes("pain=hard") && location.search.includes("sort=pain")`,
    );
    equal(await phone.eval("history.length"), before, "history after choosing");
    const shown = await phone.eval(
      `document.querySelector("${SHEET} .drawer-end .btn:last-of-type").innerText`,
    );
    await phone.click("Show ", SHEET);
    await phone.until(`!document.querySelector("dialog[open]")`, "the sheet to close");
    equal(await phone.eval(FOCUS), "Filters, 1 on", "focus after closing");
    equal(shown, `Show ${await phone.eval(COUNT)} games`, "count in the sheet");
  });
  await step("the sheet keeps the focus, and Escape gives it back", async () => {
    await phone.press("Enter");
    await phone.until(`!!document.querySelector("${SHEET}")`, "the sheet");
    for (let i = 0; i < 70; i++) {
      await phone.press("Tab", i % 9 === 8 ? 8 : 0);
      ok(
        await phone.eval(
          // Past the last control a browser goes to its own buttons, and then the page has none.
          `document.activeElement === document.body || !!document.activeElement.closest("${SHEET}")`,
        ),
        `Tab ${i + 1} left the sheet`,
      );
    }
    await phone.press("Escape");
    await phone.until(`!document.querySelector("dialog[open]")`, "the sheet to close");
    equal(await phone.eval(FOCUS), "Filters, 1 on", "focus after Escape");
  });
  await step("search, filters and order survive a game, Back and a reload", async () => {
    await phone.fill("Search the library", "souls");
    await phone.until(`location.search.includes("q=souls")`);
    await sleep(400);
    const list = await phone.eval(CARDS);
    ok(list.length > 1, `only ${list.length} games`);
    const state = `location.search + document.querySelector('[aria-label="Search the library"]').value +
      [...document.querySelectorAll(".chips .chip")].map((c) => c.innerText)`;
    const was = await phone.eval(state);
    await phone.eval(`document.querySelector(".gcard-link").click()`);
    await phone.until(`location.pathname.startsWith("/games/")`);
    await phone.see("About the game");
    await phone.eval("history.back()");
    for (const when of ["Back", "a reload"]) {
      await phone.until(`${CARDS}.length === ${list.length}`, `the games after ${when}`);
      equal(await phone.eval(state), was, `address, search and chips after ${when}`);
      equal(await phone.eval(CARDS), list, `games after ${when}`);
      if (when === "Back") {
        await phone.eval("location.reload()");
        await sleep(300);
      }
    }
    await phone.click("Filters, ");
    const on = `[...document.querySelectorAll("${SHEET} [aria-pressed=true]")].map((b) => b.innerText)`;
    equal(await phone.eval(on), ["All", "Hardcore", "Most pain"], "choices in the sheet");
    ok(await phone.has("Best match", SHEET), "no best match while searching");
    await phone.click("Clear all", SHEET);
    await phone.until(`!location.search.includes("q=")`);
    equal(await phone.eval(on), ["All", "Any pain", "Most pain"], "after Clear all");
    await phone.press("Escape");
  });
  await step("a game sits in the range that names its length", async () => {
    const found = async (time) => {
      await phone.goto(`/library?genre=all&pain=all&sort=featured&q=Elden+Ring&time=${time}`);
      return phone.eval(CARDS + ".map((t) => t.toLowerCase())");
    };
    equal(await found("life"), ["elden ring"], "60h+");
    await phone.see("60h+");
    equal(await found("month"), [], "25–59h");
    ok((await found("week"))[0].includes("nightreign"), "Nightreign isn't in 10–24h");
  });
}
