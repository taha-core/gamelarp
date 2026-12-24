// The opening scene: its pictures, its controls and what happens when somebody is in a hurry.
import { sleep } from "../browser.mjs";
import { equal, ok } from "../players.mjs";

/** What the scene says it is showing, in every place that says so. */
const STATE = `(() => {
  const slide = document.querySelector(".slide.on");
  const frames = [...document.querySelectorAll(".stage-img")]
    .filter((frame) => getComputedStyle(frame).visibility === "visible");
  return {
    title: slide.getAttribute("aria-label").replace(/^.*?: /, ""),
    heading: slide.querySelector("h2").textContent.trim(),
    link: slide.querySelector(".btns a").getAttribute("href").split("/").pop(),
    thumb: document.querySelector(".thumb[aria-current]").getAttribute("aria-label").slice(5),
    art: frames.map((frame) => frame.dataset.art).join(),
    drawn: frames.every((frame) => frame.querySelector("img").naturalWidth > 0),
  };
})()`;

/** The two pictures of the slide that is on, measured rather than believed. */
const LAYERS = `(async () => {
  const slug = document.querySelector(".slide.on .btns a").getAttribute("href").split("/").pop();
  const back = document.querySelector(".stage-img.on .behind img");
  const front = document.querySelector(".slide.on .character img");
  if (!back || !front) return { slug, missing: back ? "character" : "background" };
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [100, Math.round((100 * front.naturalHeight) / front.naturalWidth)];
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  pen.drawImage(front, 0, 0, canvas.width, canvas.height);
  const alpha = pen.getImageData(0, 0, canvas.width, canvas.height).data.filter((_, i) => i % 4 === 3);
  const share = (test) => alpha.filter(test).length / alpha.length;
  // An img with a srcset reports the size it is laid out at, so the files are opened on their own.
  const [rear, figure] = await Promise.all(
    [back, front].map(async ({ currentSrc }) => {
      const file = Object.assign(new Image(), { src: currentSrc });
      await file.decode();
      return file;
    }),
  );
  const box = front.getBoundingClientRect();
  const frame = back.getBoundingClientRect();
  return {
    slug,
    files: [back, front].map((img) => img.currentSrc.split("/images/")[1]),
    clear: share((a) => a < 8),
    solid: share((a) => a > 247),
    // Pixels in the file for each pixel on the screen. Below 1 the picture is being enlarged.
    sharp: [
      Math.min(rear.naturalWidth / frame.width, rear.naturalHeight / frame.height),
      figure.naturalWidth / box.width,
    ].map((n) => n / devicePixelRatio),
    seen: front.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
      Math.min(box.right, innerWidth) - Math.max(box.left, 0) > box.width * 0.8,
  };
})()`;

async function hasLayers(tab, title) {
  const { slug, missing, files, clear, solid, seen, sharp } = await tab.eval(LAYERS);
  ok(!missing, `${title} has no ${missing}`);
  ok(files[0].startsWith(`${slug}/backdrop-`), `${title} stands in front of ${files[0]}`);
  ok(files[1].startsWith(`${slug}/character-`), `${title} shows ${files[1]}`);
  ok(seen, `the character of ${title} can't be seen`);
  ok(clear > 0.2 && solid > 0.2, `${title}: ${clear} is transparent and ${solid} is solid`);
  ok(Math.min(...sharp) > 0.98, `${title} is enlarged: ${sharp}`);
}

async function agrees(tab, title) {
  await tab.until(
    `document.querySelector(".slide.on").getAttribute("aria-label").endsWith(${JSON.stringify(title)})`,
    `the slide of ${title}`,
  );
  await sleep(1100);
  await tab.until(
    `[...document.querySelectorAll(".stage-img")]
      .filter((frame) => getComputedStyle(frame).visibility === "visible").length === 1`,
    "the art of the game before to go",
  );
  const { heading, link, thumb, art, drawn, title: label } = await tab.eval(STATE);
  equal([label, thumb], [title, title], "label and thumbnail");
  equal(heading.replace(/\s+/g, " "), title, "heading");
  equal(art, link, "the art and the link");
  ok(drawn, `${title} came on without its picture`);
}

export default async function ({ page, step }) {
  const tab = await page();
  const titles = async (t) =>
    t.eval(
      `[...document.querySelectorAll(".thumb")].map((b) => b.getAttribute("aria-label").slice(5))`,
    );
  let all;
  await step("only the first scene and the next one are fetched at the start", async () => {
    await tab.goto("/");
    const files = (layer) => [
      ...new Set(
        tab.requests
          .map(({ url }) => url)
          .filter((url) => url.includes("/images/") && url.includes(`/${layer}-`)),
      ),
    ];
    for (let i = 0; i < 200 && files("character").length < 2; i++) await sleep(250);
    await sleep(1500); // time for a third one to give itself away
    for (const layer of ["backdrop", "character"]) {
      equal(files(layer).length, 2, `files called ${layer}: ${files(layer).join(" ")}`);
    }
    all = await titles(tab);
    equal(all.length, 6, "featured games");
  });
  await step("every slide shows its own background, character, title and link", async () => {
    await tab.click("Stop changing games");
    for (const title of all) {
      await tab.click(`Show ${title}`);
      await agrees(tab, title);
      await hasLayers(tab, title);
    }
  });
  await step("the character and the background move by different amounts", async () => {
    const at = `[".drift", ".slide.on .character"].map((el) => new DOMMatrix(getComputedStyle(document.querySelector(el)).transform).e)`;
    await tab.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 60, y: 400 });
    await sleep(1200);
    const [back, front] = await tab.eval(at);
    ok(back > 3 && front > back * 2, `background ${back}px, character ${front}px`);
  });
  await step("fast clicks end on the last one", async () => {
    await tab.eval(async () => {
      const thumbs = [...document.querySelectorAll(".thumb")];
      for (const i of [1, 4, 0, 5, 2, 3]) {
        thumbs[i].click();
        await new Promise((r) => setTimeout(r, 70));
      }
    });
    await agrees(tab, all[3]);
  });
  await step("it works from the keyboard", async () => {
    await tab.eval(`document.querySelectorAll(".thumb")[1].focus()`);
    await tab.press("Enter");
    await agrees(tab, all[1]);
  });
  await step("pause holds the slide and the air in it", async () => {
    await sleep(7600);
    equal((await tab.eval(STATE)).title, all[1], "slide after 7 seconds");
    const moving = `document.querySelector(".stage-img.on .air").getAnimations({ subtree: true })
      .filter((a) => a.playState === "running").length`;
    equal(await tab.eval(moving), 0, "pieces still moving");
    await tab.click("Keep changing games");
    await tab.until(`(${moving}) > 0`, "the air to move again");
    await tab.eval(`window.scrollTo({ top: innerHeight * 2.5, behavior: "instant" })`);
    await tab.until(`(${moving}) === 0`, "the air to stand still off screen");
  });
  await step("a scene with a missing picture goes back to the banner", async () => {
    for (const layer of ["backdrop", "character"]) {
      const other = await page();
      await other.call("Network.setBlockedURLs", { urls: [`*silksong/${layer}*`] });
      await other.goto("/");
      await other.click(`Show ${all[1]}`);
      await agrees(other, all[1]);
      const left = await other.eval(`({
        banner: document.querySelector(".stage-img.on img").currentSrc.includes("silksong/hero"),
        character: !!document.querySelector(".slide.on .character"),
      })`);
      equal(left, { banner: true, character: false }, `without its ${layer}`);
    }
  });
  await step("a game without any of its pictures still has a readable slide", async () => {
    const other = await page();
    await other.call("Network.setBlockedURLs", {
      urls: ["*silksong/hero*", "*silksong/backdrop*", "*silksong/character*"],
    });
    await other.goto("/");
    await other.click(`Show ${all[1]}`);
    await other.until(`document.querySelectorAll(".slide")[1].classList.contains("on")`);
    await sleep(900);
    const seen = await other.eval(`(() => {
      const [r, g, b] = getComputedStyle(document.querySelector(".stage-art")).backgroundColor
        .match(/[\\d.]+/g).map(Number);
      return { dark: Math.max(r, g, b) < 90, title: document.querySelector(".slide.on h2").checkVisibility() };
    })()`);
    equal(seen, { dark: true, title: true });
  });
  await step("on a phone a sideways swipe changes games and scrolling doesn't", async () => {
    const phone = await page({ width: 390, height: 844, phone: true });
    await phone.goto("/");
    await phone.click("Stop changing games");
    const swipe = async (dx, dy) => {
      const at = (type, x, y) =>
        phone.call("Input.dispatchTouchEvent", {
          type,
          touchPoints: type === "touchEnd" ? [] : [{ x, y }],
        });
      await at("touchStart", 300, 420);
      await at("touchMove", 300 + dx / 2, 420 + dy / 2);
      await at("touchMove", 300 + dx, 420 + dy);
      await at("touchEnd");
    };
    await swipe(-70, -260);
    await sleep(700);
    equal((await phone.eval(STATE)).title, all[0], "slide after scrolling");
    await phone.eval(`window.scrollTo({ top: 0, behavior: "instant" })`);
    await swipe(-180, 8);
    await agrees(phone, all[1]);
    for (const title of all) {
      await phone.click(`Show ${title}`);
      await agrees(phone, title);
      await hasLayers(phone, title);
    }
    const fits = `(() => {
      const inside = (el) => { const b = el.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight; };
      return [...document.querySelectorAll(".slide.on .btns > *")].every(inside) &&
        document.documentElement.scrollWidth <= innerWidth;
    })()`;
    ok(await phone.eval(fits), "a button is off the screen");
  });
}
