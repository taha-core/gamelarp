// Pick your pain on the home page: the panels, the meter, the draw and the cards all follow one
// level, whether it is chosen with a pointer, the keyboard or a finger.
import { sleep } from "../browser.mjs";
import { equal, ok, player } from "../players.mjs";

/** Everything in the section that has to be on the same level. */
const ALL = `(() => {
  const open = document.querySelector(".hurt-copies > [data-open], .hurt-deck > [data-open]");
  const row = document.querySelector(".hurt-cards");
  const bars = [...row.querySelectorAll(".gcard .pain")];
  const lights = [...document.querySelectorAll(".hurt-light i")];
  return JSON.stringify({
    panel: Number(open.dataset.level),
    meter: Number(document.querySelector(".hurt-meter input").value),
    light: lights.findIndex((el) => el.className === "on") + 1,
    cards: row.ariaBusy === "true" ? [] : [...new Set(bars.map((bar) => Number(bar.dataset.pain)))],
    library: Number(new URLSearchParams(document.querySelector(".hurt-next .btn").search).get("level")),
  });
})()`;
const OPEN = ":is(.hurt-copies, .hurt-deck) > [data-open]";
const GAME = `document.querySelector("${OPEN} .hurt-game span").textContent`;
/** The level whose slab of the G is lit, and how high the top slab stands. */
const LIT = `[...document.querySelectorAll(".hurt-g g")].findIndex((el) => el.matches(".on")) + 1`;
const TOP = `-document.querySelector(".hurt-g g:last-of-type").transform.baseVal[0].matrix.f`;
const LUCK = `(() => {
  const luck = document.querySelector(".luck[data-open]");
  return luck && {
    name: luck.querySelector("h3").innerText.replace(/\\s+/g, " "),
    pain: Number(luck.querySelector(".pain").dataset.pain),
    slug: luck.querySelector(".btns a").pathname.split("/").pop(),
    facts: [...luck.querySelectorAll("dd")].filter((el) => el.innerText.trim()).length,
    focus: luck.contains(document.activeElement),
  };
})()`;

export default async function ({ page, step }) {
  const tab = await page();
  /** Waits until every part says `level`, and nothing else. */
  const on = (level, where = tab) => {
    const all = { panel: level, meter: level, light: level, cards: [level], library: level };
    return where.until(`${ALL} === ${JSON.stringify(JSON.stringify(all))}`, `level ${level}`);
  };
  const bring = (where = tab) =>
    where.eval(`document.querySelector(".hurt").scrollIntoView({ behavior: "instant" })`);
  const mouse = (type, x, y, more = {}) =>
    tab.call("Input.dispatchMouseEvent", { type, x, y, ...more });
  const point = async (level) => {
    const [x, y] = await tab.eval(`(() => {
      const box = document.querySelectorAll(".hurt-pick")[${level - 1}].getBoundingClientRect();
      return [box.x + box.width / 2, box.y + box.height / 3];
    })()`);
    await mouse("mouseMoved", x, y);
  };
  /** Brings the G into view and finds the side of a slab: at its left end, in front or at its right end. */
  const slab = (level, at = "front", where = tab) =>
    where.eval(`(() => {
      const el = document.querySelectorAll(".hurt-g g")[${level - 1}];
      el.scrollIntoView({ block: "center", behavior: "instant" });
      const { left, bottom, width } = el.getBoundingClientRect();
      const [x, up] = ${JSON.stringify({ left: [0.03, 0.33], front: [0.5, 0.035], right: [0.97, 0.3] }[at])};
      return [left + x * width, bottom - up * width];
    })()`);

  await step("it starts on level 3, and every part of it says so", async () => {
    await tab.goto("/");
    await bring();
    await on(3);
    const images = await tab.eval(`document.querySelectorAll(".hurt img").length`);
    ok(images <= 40, `${images} images`);
  });
  await step("pointing at a panel opens it, and it stays open", async () => {
    await point(5);
    await on(5);
    await mouse("mouseMoved", 720, 100);
    await sleep(400);
    await on(5);
  });
  await step("the G opens the level whose slab is pointed at", async () => {
    for (const level of [2, 5, 1, 4]) {
      await mouse("mouseMoved", ...(await slab(level)));
      await on(level);
      equal(await tab.eval(LIT), level, "the slab that is lit");
      await mouse("mouseMoved", 300, 90);
      await sleep(700); // it closes again
    }
  });
  await step("sideways the G is pulled apart, and stays on its level", async () => {
    await mouse("mouseMoved", ...(await slab(2, "left")));
    await on(2);
    await tab.until(`${TOP} < 78`, "the stack to close");
    await mouse("mouseMoved", ...(await slab(2, "right")));
    await tab.until(`${TOP} > 88`, "the stack to open");
    await on(2);
    await bring();
  });
  await step("a quick run across ends on the panel under the pointer", async () => {
    const y = await tab.eval(
      `(() => { const box = document.querySelector(".hurt-row").getBoundingClientRect(); return box.y + 180; })()`,
    );
    for (const x of [1300, 900, 500, 200, 60, 400, 800, 1200, 1000, 560]) {
      await mouse("mouseMoved", x, y);
      await sleep(25);
    }
    // Not after a fixed time: on a busy computer the panels are still sliding by then.
    const under = `Number(document.elementFromPoint(560, ${y}).closest("[data-open]")?.dataset.level)`;
    const level = await tab.until(under, "the panel under the pointer to open");
    await on(level);
    equal(await tab.eval(under), level, "the panel under the pointer");
  });
  await step("a click locks a level until another one is clicked", async () => {
    await tab.click("Level 2, ", ".hurt");
    await on(2);
    await tab.see("Locked in");
    await point(4);
    await sleep(500);
    await on(2);
    equal(await tab.eval(`document.querySelector(".hurt-slot[data-peek]").dataset.level`), "4");
    await tab.click("Level 4, ", ".hurt");
    await on(4);
  });
  await step("then the G only shows what it points at, until it is clicked too", async () => {
    for (const level of [1, 4]) {
      const [x, y] = await slab(level);
      await mouse("mouseMoved", x, y);
      await sleep(500);
      equal(await tab.eval(LIT), level, "the slab that is lit");
      await on(5 - level);
      for (const type of ["mousePressed", "mouseReleased"])
        await mouse(type, x, y, { button: "left", clickCount: 1 });
      await on(level);
    }
    await bring();
  });
  await step("the arrow keys go from panel to panel, and along the meter", async () => {
    await tab.eval(`document.querySelectorAll(".hurt-pick")[3].focus()`);
    await tab.press("ArrowLeft");
    await on(3);
    equal(await tab.eval(`document.activeElement.ariaLabel.split(",")[0]`), "Level 3", "focus");
    await tab.eval(`document.querySelector(".hurt-meter input").focus()`);
    await tab.press("ArrowRight");
    await tab.press("ArrowRight");
    await on(5);
    const [said, count] = await tab.eval(
      `[document.activeElement.ariaValueText, document.querySelector("${OPEN} .hurt-facts b").innerText]`,
    );
    equal(said, `Level 5, Nightmare, ${count} games`);
  });
  await step("the handle is dragged along the meter and comes to rest on a level", async () => {
    const { x, y, width } = await tab.eval(
      `document.querySelector(".hurt-track > canvas").getBoundingClientRect().toJSON()`,
    );
    const at = (level) => 14 + ((level - 0.5) / 5) * (width - 28);
    const held = { button: "left", buttons: 1, clickCount: 1 };
    await mouse("mousePressed", x + at(5), y + 24, held);
    for (let level = 5; level > 1.7; level -= 0.3) {
      await mouse("mouseMoved", x + at(level), y + 24, held);
      await sleep(20);
    }
    await mouse("mouseReleased", x + at(1.8), y + 24, { button: "left", clickCount: 1 });
    await on(2);
    const rest = `parseFloat(document.querySelector(".hurt-meter").style.getPropertyValue("--x"))`;
    await tab.until(`Math.abs(${rest} - ${at(2)}) < 1`, "the handle to rest on level 2");
  });
  await step("its games are turned over, and the one on show opens", async () => {
    await tab.click("Stop changing games", OPEN);
    const first = await tab.eval(GAME);
    await tab.click("Next casual game", OPEN);
    await tab.until(`${GAME} !== ${JSON.stringify(first)}`, "the next game");
    await tab.click("Previous casual game", OPEN);
    await tab.until(`${GAME} === ${JSON.stringify(first)}`, "the game before");
    await tab.click("Next casual game", OPEN);
    const name = await tab.until(`${GAME} !== ${JSON.stringify(first)} && ${GAME}`);
    const slug = await tab.eval(`document.querySelector("${OPEN} .hurt-now a").pathname`);
    await tab.until(
      `document.querySelector(".hurt-backs [data-art]").dataset.art === "${slug.split("/").pop()}"`,
      "its art",
    );
    await tab.click("View game", OPEN);
    await tab.until(`location.pathname === "${slug}"`);
    await tab.see(name);
    await tab.eval("history.back()");
    await tab.until(`!!document.querySelector(".hurt")`, "Home");
    await bring();
    await on(2);
    equal(await tab.eval(GAME), name, "the game that was left");
  });

  await step("passing over the G doesn't draw another game", async () => {
    await tab.goto("/");
    await tab.click("Test my luck");
    const { name } = await tab.until(LUCK, "a game");
    await mouse("mouseMoved", ...(await slab(1)));
    await sleep(500);
    equal((await tab.eval(LUCK))?.name, name, "the game that was drawn");
  });
  await step("Test my luck draws games of the level, never one twice in a row", async () => {
    await player(tab);
    await tab.goto("/");
    await tab.click("Level 5, ", ".hurt");
    await tab.click("Test my luck");
    const seen = [];
    for (let i = 0; i < 4; i++) {
      const drawn = await tab.until(
        `(() => { const now = ${LUCK}; return now && now.name !== ${JSON.stringify(seen.at(-1) ?? "")} && now.focus && now; })()`,
        `game ${i + 1} to be drawn`,
      );
      equal([drawn.pain, drawn.facts], [5, 3], `level and facts of ${drawn.name}`);
      ok(!seen.includes(drawn.name), `${drawn.name} came again: ${seen}`);
      seen.push(drawn.name);
      if (i < 3) await tab.click("Roll again");
    }
  });
  await step("the drawn game goes into the library, and the panels come back", async () => {
    const { name, slug } = await tab.eval(LUCK);
    await tab.click(`Add ${name} to my library`, ".luck");
    await tab.click("Plan to play", "body");
    await tab.until(
      `fetch("/api/library").then((res) => res.json()).then((all) => all.some((e) => e.gameSlug === "${slug}"))`,
      `${slug} in the library`,
    );
    await tab.until(`!document.querySelector("[role=menu]")`, "the menu to close");
    await tab.press("Escape");
    await tab.until(`!document.querySelector(".luck")`, "the panels to come back");
    equal(await tab.eval(`document.activeElement.innerText.trim().toLowerCase()`), "test my luck");
    await on(5);
  });

  const phone = await page({ width: 390, height: 844, phone: true });
  await step("leaving with the handle or the air still on its way breaks nothing", async () => {
    for (const end of [0.9, 0.2, 0.9, 0.2]) {
      await tab.click("GameLarp home", ".nav");
      await tab.until(`!!document.querySelector(".hurt-meter")`, "Home");
      await bring();
      await sleep(900);
      const { x, y, width } = await tab.eval(
        `document.querySelector(".hurt-track > canvas").getBoundingClientRect().toJSON()`,
      );
      const at = [x + width * end, y + 24];
      await mouse("mousePressed", ...at, { button: "left", buttons: 1, clickCount: 1 });
      void mouse("mouseReleased", ...at, { button: "left", clickCount: 1 });
      // In the page, because a click from here comes when the handle is at rest again.
      await tab.eval(
        `[...document.querySelectorAll(".nav a")].find((a) => a.innerText === "Library").click()`,
      );
      await tab.until(`!document.querySelector(".hurt")`, "Home to be gone");
      await sleep(300);
    }
    const thrown = tab.errors.filter((line) => line.startsWith("exception"));
    equal(thrown, [], "errors");
  });
  await step("on a phone there is one card at a time, with its neighbours looking in", async () => {
    await phone.goto("/");
    await bring(phone);
    await on(3, phone);
    const seen = await phone.eval(`(() => {
      const boxes = [...document.querySelectorAll(".hurt-deck > li")].map((el) => el.getBoundingClientRect());
      const controls = [...document.querySelectorAll("${OPEN} :is(a, button), .hurt-dash button, .hurt-next header :is(a, button)")];
      return {
        middle: Math.round(boxes[2].x + boxes[2].width / 2),
        wide: boxes[2].width > innerWidth * 0.75,
        neighbours: boxes[1].right > 8 && boxes[3].left < innerWidth - 8,
        page: document.documentElement.scrollWidth,
        art: [...document.querySelectorAll(".hurt-deck > li")].map((el) => !!el.querySelector("img")),
        small: controls.map((el) => [el.innerText || el.ariaLabel, Math.round(el.getBoundingClientRect().height)]).filter(([, tall]) => tall < 44),
      };
    })()`);
    // The outer two are out of sight, so their art isn't loaded.
    const art = [false, true, true, true, false];
    equal(seen, { middle: 195, wide: true, neighbours: true, page: 390, art, small: [] });
  });
  await step("a tap on the G picks a level", async () => {
    for (const level of [5, 3]) {
      const [x, y] = await slab(level, "front", phone);
      await phone.call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      await phone.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await on(level, phone);
    }
    await bring(phone);
  });
  /** Puts a finger down at `from`, moves it to `to` and lifts it. */
  const swipe = async (from, to, y) => {
    const touch = (type, x) =>
      phone.call("Input.dispatchTouchEvent", { type, touchPoints: x == null ? [] : [{ x, y }] });
    await touch("touchStart", from);
    for (let i = 1; i <= 12; i++) {
      await touch("touchMove", from + ((to - from) * i) / 12);
      await sleep(16);
    }
    await touch("touchEnd");
  };
  await step("a swipe goes to the next level and back, and a nudge to neither", async () => {
    const y = await phone.eval(`(() => {
      const box = document.querySelector(".hurt-deck").getBoundingClientRect(); return box.y + 160; })()`);
    await swipe(300, 60, y);
    await on(4, phone);
    await swipe(220, 190, y);
    await sleep(900);
    await on(4, phone);
    await swipe(90, 330, y);
    await on(3, phone);
  });
  await step("a finger drags the meter, and the cards follow", async () => {
    await phone.eval(
      `document.querySelector(".hurt-dash").scrollIntoView({ block: "center", behavior: "instant" })`,
    );
    const box = await phone.eval(
      `document.querySelector(".hurt-track > canvas").getBoundingClientRect().toJSON()`,
    );
    const at = (level) => box.x + 14 + ((level - 0.5) / 5) * (box.width - 28);
    await swipe(at(3), at(1), box.y + 24);
    await on(1, phone);
    const card = `document.querySelector(".hurt-deck > li").getBoundingClientRect()`;
    await phone.until(`Math.abs(${card}.x + ${card}.width / 2 - 195) < 3`, "the first card");
  });
  await step("the draw fits on a phone", async () => {
    await phone.click("Test my luck");
    const drawn = await phone.until(LUCK, "a game");
    equal([drawn.pain, drawn.facts], [1, 3], `level and facts of ${drawn.name}`);
    await phone.until(
      `document.querySelector(".luck-copy").getAnimations({ subtree: true })
         .every(({ playState }) => playState === "finished")`,
      "everything to be in its place",
    );
    const cut = await phone.eval(`(() => {
      const luck = document.querySelector(".luck").getBoundingClientRect();
      return [...document.querySelectorAll(".luck :is(h3, dd, a, button)")].filter((el) => {
        const box = el.getBoundingClientRect();
        return box.left < 0 || box.right > innerWidth || box.top < luck.top || box.bottom > luck.bottom;
      }).map((el) => el.innerText || el.ariaLabel);
    })()`);
    equal(cut, [], "cut off");
  });
}
