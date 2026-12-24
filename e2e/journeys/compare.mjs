// Games side by side on a phone, where two fit and the others are a button away.
import { sleep } from "../browser.mjs";
import { equal, ok } from "../players.mjs";

/** Everything in the comparison that reaches past the box it sits in. */
const COLUMNS = `(() => {
  const box = document.querySelector(".table-scroll").getBoundingClientRect();
  const row = [...document.querySelectorAll(".compare-table tbody tr")].map((tr) => {
    const [label, ...cells] = [...tr.children].map((el) => el.getBoundingClientRect());
    return { above: cells.every((c) => c.top >= label.bottom - 1), tops: cells.map((c) => c.top) };
  });
  const heads = [...document.querySelectorAll(".compare-table thead th")];
  return {
    page: document.documentElement.scrollWidth <= innerWidth,
    widths: heads.map((th) => Math.round(th.getBoundingClientRect().width)),
    inside: heads.flatMap((th) => [th, ...th.querySelectorAll("img, a, button")]).filter((el) => {
      const { left, right } = el.getBoundingClientRect();
      return left >= box.left - 1 && right <= box.right + 1;
    }).length,
    all: heads.flatMap((th) => [th, ...th.querySelectorAll("img, a, button")]).length,
    above: row.every((r) => r.above),
    level: row.every((r) => new Set(r.tops).size === 1),
  };
})()`;

export default async function ({ page, step }) {
  const phone = await page({ width: 390, height: 844, phone: true });
  await step("two games fit side by side, each label above its pair", async () => {
    for (const width of [360, 390]) {
      await phone.size(width, 844, true);
      await phone.goto("/compare?games=elden-ring%2Csekiro");
      await phone.until(`document.querySelectorAll(".compare-table thead th").length === 2`);
      const { page, widths, inside, all, above, level } = await phone.eval(COLUMNS);
      ok(page, `the page scrolls sideways at ${width}`);
      equal(widths[0], widths[1], `column widths at ${width}`);
      equal(inside, all, `parts of the two games on screen at ${width}`);
      ok(above, `a label isn't above its values at ${width}`);
      ok(level, `values of one row start at different heights at ${width}`);
    }
    ok(!(await phone.has("Next game")), "two games have nothing to page through");
  });
  await step("taking out, adding, only what differs, and the shared link", async () => {
    await phone.click("Take Sekiro: Shadows Die Twice out");
    await phone.see("Add a second game");
    for (const game of ["hades", "stray"]) {
      await phone.fill("Add another game", game);
      await phone.press("Enter");
      await phone.until(`location.search.includes("${game}")`);
    }
    const rows = `document.querySelectorAll(".compare-table tbody tr").length`;
    const all = await phone.eval(rows);
    await phone.click("Only what differs");
    await phone.until(`${rows} < ${all}`, "equal rows to go");
    await phone.click("Copy link");
    await phone.until(`/Link copied|Copying is blocked/.test(document.body.innerText)`);
    await phone.eval("location.reload()");
    await sleep(300);
    await phone.until(`document.querySelectorAll(".compare-table thead th").length === 3`);
    await phone.until(`${rows} === ${all}`, "every row after opening the link again");
  });
  await step("the third and fourth game are announced and a button away", async () => {
    await phone.goto("/compare?games=elden-ring,sekiro,hades,celeste");
    const seen = `[...document.querySelectorAll(".compare-table thead th")].filter((th) => {
      const { left, right } = th.getBoundingClientRect();
      return left > -2 && right < innerWidth + 2;
    }).map((th) => th.querySelector("a").innerText)`;
    await phone.see("1 and 2 of 4 games");
    equal(await phone.eval(seen), ["Elden Ring", "Sekiro: Shadows Die Twice"]);
    await phone.click("Next game");
    await phone.see("2 and 3 of 4 games");
    await phone.click("Next game");
    await phone.see("3 and 4 of 4 games");
    await sleep(400);
    equal(await phone.eval(seen), ["Hades", "Celeste"]);
    await phone.click("Next game");
    await phone.see("3 and 4 of 4 games");
    await phone.eval(`document.querySelector(".table-scroll").scrollTo({ left: 0 })`);
    await phone.see("1 and 2 of 4 games");
  });
}
