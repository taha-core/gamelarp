// Finding a game: filters in the address, search, comparing, the PC check and suggestions.
import { equal, must, ok, player } from "../players.mjs";

export default async function ({ page, step }) {
  const tab = await page();
  await step("filters are in the address and survive a reload, a visit and Back", async () => {
    await tab.goto("/library?genre=racing&pain=all&sort=featured");
    await tab.see("Racing");
    await tab.click("More filters");
    await tab.fill("Platform", "xbox");
    await tab.fill("Time to finish", "month");
    const before = await tab.eval(
      `document.querySelector(".lib-count, .library .display").innerText`,
    );
    ok(
      (await tab.eval("location.search")).includes("platform=xbox"),
      "platform isn't in the address",
    );
    await tab.eval("location.reload()");
    await tab.see("25–59h");
    equal(
      await tab.eval(`document.querySelector(".lib-count, .library .display").innerText`),
      before,
    );
    await tab.eval(`document.querySelector(".gcard-link").click()`);
    await tab.until(`location.pathname.startsWith("/games/")`);
    await tab.eval("history.back()");
    await tab.until(`location.search.includes("time=month")`);
    await tab.see("25–59h");
    await tab.click("Clear all");
    await tab.until(`!location.search.includes("platform")`);
  });
  await step("a panel of Pick your pain leads to exactly its games", async () => {
    await tab.goto("/");
    await tab.click("Level 5, ", ".hurt");
    const said = await tab.eval(`document.querySelectorAll(".hurt-pick")[4].ariaLabel`);
    await tab.click("Explore games", ".hurt-copies > [data-open]");
    await tab.until(`location.search.includes("level=5")`);
    const count = await tab.until(`document.querySelector(".library-count b")?.textContent`);
    await tab.see("Level 5");
    equal(said, `Level 5, Nightmare, ${count} games`);
    await tab.eval("history.back()");
    await tab.click("View all", ".hurt-next");
    await tab.until(`document.querySelector(".library-count b")?.textContent === "${count}"`);
    await tab.click("Any pain", ".filters");
    await tab.until(`!location.search.includes("level")`);
  });
  await step("on a phone the other filters are a drawer", async () => {
    const phone = await page({ width: 390, height: 844, phone: true });
    await phone.goto("/library?genre=all&pain=all&sort=featured");
    await phone.click("Filters");
    await phone.until(`!!document.querySelector("dialog.drawer[open]")`, "the drawer");
    await phone.fill("Platform", "switch", ".drawer");
    await phone.until(`location.search.includes("platform=switch")`);
    await phone.click("Show ", ".drawer");
    await phone.until(`!document.querySelector("dialog[open]")`, "the drawer to close");
    await phone.until(`!!document.querySelector('[aria-label="Remove the filter Switch"]')`);
  });
  await step("search knows short names, typos and studios", async () => {
    await tab.eval(`document.activeElement.blur()`);
    await tab.press("/");
    await tab.until(`document.activeElement.matches("dialog[open] input")`, "the search box");
    await tab.type("rdr2");
    await tab.until(
      `document.querySelector("dialog[open] [role=option]")?.innerText.includes("Red Dead Redemption 2")`,
    );
    await tab.click("Clear");
    await tab.type("eldn ring");
    await tab.see("Did you mean Elden Ring");
    await tab.click("Clear");
    await tab.type("fromsoft");
    await tab.see("FromSoftware");
    await tab.press("Escape");
  });
  await step("compare games, also from a shared link and with gaps", async () => {
    await tab.goto("/games/elden-ring");
    await tab.click("Compare");
    await tab.see("Add a second game");
    await tab.fill("Add another game", "bloodborne");
    await tab.press("Enter");
    await tab.until(`location.search.includes("bloodborne")`);
    await tab.see("Not known");
    const rows = await tab.eval(`document.querySelectorAll(".compare-table tbody tr").length`);
    await tab.click("Only what differs");
    ok(
      (await tab.eval(`document.querySelectorAll(".compare-table tbody tr").length`)) < rows,
      "nothing hidden",
    );
    await tab.goto("/compare?games=hades,celeste,nothing,stray");
    equal(
      await tab.eval(`document.querySelectorAll(".compare-game").length`),
      3,
      "games in the link",
    );
  });
  await step("the PC check explains what it doesn't know", async () => {
    await tab.goto("/games/elden-ring");
    await tab.click("Check my PC");
    await tab.fill("System", "Windows 11");
    await tab.fill("Processor", "Core i5-8400");
    await tab.fill("Graphics card", "Voodoo 9000");
    await tab.fill("Memory, in GB", "8");
    await tab.click("Check my PC");
    await tab.see("Below the minimum list: memory. Can't tell about: graphics card");
    await tab.see("isn't in our list");
    await tab.see("4 GB short");
    await tab.click("Change my PC");
    await tab.fill("Memory, in GB", "16");
    await tab.click("Check my PC");
    await tab.see("Can't tell yet: graphics card");
  });
  await step("suggestions follow the answers, and hidden games stay away", async () => {
    await tab.goto("/next");
    await tab.see("games fit");
    const titles = () =>
      tab.eval(
        `[...document.querySelectorAll(".suggestions h3")].map((h) => h.innerText).join("|")`,
      );
    const first = await titles();
    await tab.click("Make me suffer");
    await tab.until(`location.search.includes("mood=hard")`);
    ok((await titles()) !== first, "an answer changed nothing");
    const gone = (await titles()).split("|")[0];
    await tab.click("Not this one");
    await tab.see("won't be suggested again");
    ok(!(await titles()).split("|").includes(gone), "the hidden game is still there");
    await tab.eval("location.reload()");
    await tab.see("games fit");
    ok(!(await titles()).split("|").includes(gone), "the hidden game is back after a reload");
    await tab.click("Pick for me");
    await tab.see("Drawn at random");
  });
  await step(
    "overview: an hour on top of forty is forty-one, and one on the calendar",
    async () => {
      const mine = await page();
      await player(mine);
      await must(mine, "POST", "/library", {
        gameSlug: "hades",
        status: "CURRENTLY_PLAYING",
        hoursPlayed: 40,
      });
      await must(mine, "POST", "/library/hades/nudge", { hours: 1 });
      await must(mine, "PATCH", "/library/hades", { notes: "a private note" });
      await mine.goto("/my-library?view=overview");
      await mine.see("40 of them have no date");
      equal(
        await mine.eval(`[...document.querySelectorAll(".stats dd")][3].innerText`),
        "41",
        "hours",
      );
      await mine.see("1h logged");
      equal(
        await mine.eval(
          `document.querySelectorAll(".calendar-week button:not([data-heat='0'])").length`,
        ),
        1,
        "days",
      );
      await mine.goto("/my-library?view=recap");
      await mine.see("40h");
      await mine.click("Share this year");
      await mine.see("What visitors will see");
      await mine.click("Create the link");
      await mine.see("is shared");
      const link = await mine.eval(`document.querySelector(".share-line input").value`);
      await tab.goto(new URL(link).pathname);
      await tab.see("Game of");
      ok(
        !(await tab.eval("document.body.innerText")).includes("a private note"),
        "a note is on the shared page",
      );
      // The closed link answers 404, which is the point.
      tab.ignore.push(/^404 GET .*\/api\/shared\//);
      await mine.click("Stop sharing");
      await mine.see("The link is closed");
      await tab.eval("location.reload()");
      await tab.see("This link is closed");
    },
  );
}
