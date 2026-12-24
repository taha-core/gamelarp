// A visitor without an account: the home page, a genre, a game, its pictures, a review, a message.
import { equal, must, newName, ok } from "../players.mjs";

export default async function ({ page, step }) {
  const tab = await page();
  const name = newName("guest");
  await step("home shows its six games, and the pause button holds them", async () => {
    await tab.goto("/");
    await tab.see("Find your next larp");
    const titles = await tab.eval(
      `[...document.querySelectorAll(".thumb")].map((b) => b.getAttribute("aria-label").slice(5))`,
    );
    equal(titles.length, 6, "featured games");
    await tab.click("Stop changing games");
    for (const title of titles) {
      await tab.click(`Show ${title}`);
      await tab.until(
        `document.querySelector(".slide.on").getAttribute("aria-label").endsWith(${JSON.stringify(title)})`,
        `the slide of ${title}`,
      );
    }
    await tab.click("Keep changing games");
    ok(await tab.has("Stop changing games"), "it can't be started again");
  });
  await step(
    "a look is picked in the header, stays after a reload and can be given back",
    async () => {
      const look = () => tab.eval(`document.documentElement.dataset.look`);
      const own = await look();
      await tab.click("Colours");
      await tab.click("Gold");
      equal(await look(), "gold", "the look");
      await tab.press("ArrowRight");
      equal(await look(), "ember", "the look after an arrow key");
      await tab.eval("location.reload()");
      await tab.until(`!!document.querySelector(".thumb")`);
      equal(await look(), "ember", "the look after a reload");
      await tab.click("Colours");
      await tab.click("Same as my system");
      equal(await look(), own, "the system's look");
      await tab.press("Escape");
      ok(await tab.eval(`!document.querySelector(":popover-open")`), "Escape leaves it open");
    },
  );
  await step("each quick pick deals six covers", async () => {
    const moods = await tab.eval(
      `[...document.querySelectorAll(".mood")].map((b) => b.innerText.trim())`,
    );
    equal(moods.length, 3, "moods");
    const hands = new Set();
    for (const mood of moods) {
      await tab.click(mood, ".moods");
      await tab.until(`document.querySelectorAll(".hand .held img").length === 6`);
      hands.add(await tab.eval(`document.querySelector(".hand").innerHTML`));
    }
    equal(hands.size, 3, "different hands");
  });
  await step("the hardest first, by pain and then hours", async () => {
    await tab.click("See the hardest first");
    await tab.until(`location.pathname.endsWith("/library") && location.search.includes("sort=")`);
    await tab.until(`!!document.querySelector(".library [data-cards] h3")`, "the library's cards");
    const top = await tab.eval(
      `[...document.querySelectorAll(".library [data-cards] h3")].slice(0, 3).map((h) => h.innerText)`,
    );
    await tab.goto("/");
    const ten = await tab.eval(`document.querySelector("#main").textContent`);
    for (const title of top) ok(ten.includes(title), `${title} isn't in the top 10`);
  });
  await step("a genre stays filtered after a reload", async () => {
    await tab.goto("/categories");
    await tab.eval(`document.querySelector('a[href$="/genres/racing"]').click()`);
    await tab.until(`location.pathname.endsWith("/genres/racing")`);
    await tab.goto("/library");
    await tab.click("Racing", ".filters");
    await tab.until(`location.search.includes("genre=racing")`);
    const count = `document.querySelector(".library-count").innerText`;
    const before = await tab.eval(count);
    await tab.eval("location.reload()");
    await tab.until(`!!document.querySelector(".library-count")`);
    equal(await tab.eval(count), before, "count after a reload");
  });
  await step("deep in the library, a game and back lands on the same card", async () => {
    await tab.goto("/library");
    await tab.click("Show 60 more");
    await tab.click("Show 60 more");
    await tab.until(`document.querySelectorAll("[data-cards] > li").length === 180`);
    const at = await tab.eval(async () => {
      const card = document.querySelectorAll("[data-cards] > li")[160];
      card.scrollIntoView({ block: "center", behavior: "instant" });
      await new Promise((r) => setTimeout(r, 400));
      const seen = { title: card.innerText, top: Math.round(card.getBoundingClientRect().top) };
      card.querySelector("a").click();
      return seen;
    });
    await tab.until(`location.pathname.includes("/games/")`);
    await tab.see("About the game");
    await tab.eval("history.back()");
    await tab.until(`document.querySelectorAll("[data-cards] > li").length === 180`);
    const back = `(() => { const card = document.querySelectorAll("[data-cards] > li")[160];
      return Math.abs(card.getBoundingClientRect().top - ${at.top}) < 8 })()`;
    await tab.until(back, `the card of ${at.title} to be where it was`);
    ok(
      await tab.eval(
        `getComputedStyle(document.querySelectorAll("[data-cards] > li")[160]).opacity === "1"`,
      ),
      "the card is invisible",
    );
  });
  await step("search reaches every game and tells close names apart", async () => {
    await tab.goto("/library");
    await tab.fill("Search the library", "elden ring");
    await tab.until(`document.querySelectorAll("[data-cards] > li").length === 2`);
    const both = await tab.eval(
      `[...document.querySelectorAll("[data-cards] h3")].map((h) => h.innerText).sort()`,
    );
    equal(both.length, 2);
    ok(
      both[0].toLowerCase() === "elden ring" && both[1].toLowerCase().includes("nightreign"),
      both.join(),
    );
  });
  await step("quick changes of the filters end on the last one", async () => {
    await tab.goto("/library");
    await tab.eval(async () => {
      const buttons = [...document.querySelectorAll(".filters button, .filters label")];
      const find = (text) => buttons.find((b) => b.innerText.trim().startsWith(text));
      for (const name of ["Horror", "Racing", "Indie", "Action", "Strategy"]) {
        find(name).click();
        await new Promise((r) => setTimeout(r, 30));
      }
    });
    await tab.until(`location.search.includes("genre=strategy")`);
    await tab.until(
      `[...document.querySelectorAll("[data-cards] > li")].slice(0, 6).every((li) =>
        getComputedStyle(li).opacity === "1" && li.getBoundingClientRect().height > 100)`,
      "all cards to be visible",
    );
  });
  await step("the gallery works with the keyboard and gives the focus back", async () => {
    await tab.goto("/games/elden-ring");
    await tab.eval(
      `document.querySelector('button[aria-label^="Open Elden Ring screenshot 1"]').focus()`,
    );
    await tab.press("Enter");
    await tab.see("1 of ");
    await tab.press("ArrowRight");
    await tab.see("2 of ");
    await tab.press("ArrowLeft");
    await tab.press("ArrowLeft");
    ok(!(await tab.text()).includes("1 of "), "Left from the first goes to the last");
    await tab.press("Escape");
    await tab.until(`!document.querySelector("dialog[open]")`);
    await tab.until(
      `document.activeElement.getAttribute("aria-label")?.includes("screenshot")`,
      "the focus to go back to a screenshot",
    );
  });
  await step("a guest's review with spoilers stays covered until asked for", async () => {
    await tab.goto("/games/hades");
    await tab.until(`!document.querySelector(".ghost-box")`, "the page to finish loading");
    await tab.click("5 stars");
    await tab.click("Peak");
    await tab.fill("Name or handle", name);
    await tab.fill("Hours played, if you know", "31");
    await tab.fill("Your review", `The mother is behind the gate all along, says ${name}`);
    await tab.click("It has spoilers");
    await tab.click("Post", ".game-write");
    await tab.see("Review posted");
    await tab.eval("location.reload()");
    await tab.see(name);
    ok(!(await tab.text()).includes("behind the gate"), "the spoiler is on the page");
    await tab.eval(
      `[...document.querySelectorAll(".rev")].find((r) => r.innerText.includes("${name}")).querySelector(".spoiler").click()`,
    );
    await tab.see("behind the gate");
    const [mine] = (await must(tab, "GET", "/games/hades/reviews")).filter(
      (review) => review.authorName === name,
    );
    equal(
      [
        mine.rating,
        mine.vibe,
        mine.hoursPlayed,
        mine.containsSpoilers,
        mine.community?.player ?? null,
      ],
      [5, "🔥 Peak", 31, true, null],
      "the saved review",
    );
  });
  await step("a message is saved, and can't be read by a guest", async () => {
    await tab.goto("/contact");
    await tab.eval((name) => {
      const type = (field, value) => {
        const el = document.querySelector(`[name=${field}]`);
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(el, value);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      };
      type("name", name);
      type("email", `${name}@example.com`);
      type("message", "Please add more games about bees");
    }, name);
    await tab.click("Send it");
    await tab.see("Your note is saved");
    tab.ignore.push(/^40[13] GET .*\/api\/admin\/messages/);
    equal((await tab.api("GET", "/admin/messages")).status, 401, "messages for a guest");
  });
}
