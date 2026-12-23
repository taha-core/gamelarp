import { equal, login, logout, must, newName, ok, player } from "../players.mjs";

// Organising a library: marks, tags, collections, replays, bulk changes and files.
export default async function ({ page, step }) {
  const p = await page();
  const one = await player(p, newName("lib"));
  const entry = async (slug) => (await must(p, "GET", "/library")).find((e) => e.gameSlug === slug);
  const shelf = () => must(p, "GET", "/me/shelf");

  await step(
    "a card's menu saves, favourites and wishlists without touching progress",
    async () => {
      await p.goto("/library?genre=all&pain=all&sort=featured&q=celeste");
      await p.click("Add Celeste to my library");
      await p.click("Favourite");
      await p.until(async () => {
        const res = await fetch("/api/me/shelf");
        return (await res.json()).marks[0]?.favourite;
      }, "the favourite to be stored");
      equal(await entry("celeste"), undefined, "a favourite isn't in the library");
      await p.click("Add Celeste to my library");
      await p.click("Playing");
      await p.until(`!!document.querySelector(".libctl.compact.st-playing")`);
      equal((await shelf()).marks[0].favourite, true);
    },
  );
  await step("hours, a tag and a collection in the game's dialog", async () => {
    await p.click("Celeste is in your library");
    await p.click("Hours, notes and tags");
    await p.fill("New tag", "Precise");
    await p.press("Enter");
    await p.until(`document.querySelectorAll('dialog .chip[aria-pressed="true"]').length === 2`);
    await p.fill("New collection", "Mountains");
    await p.press("Enter");
    await p.until(`document.querySelectorAll('dialog .chip[aria-pressed="true"]').length === 3`);
    await p.click("Log a session");
    await p.fill("Hours", "2", "dialog .session-form");
    await p.click("Log it");
    await p.see("Your copy");
    await p.until(`document.querySelector("dialog .log").innerText.includes("2h")`);
    await p.press("Escape");
    const data = await shelf();
    equal(data.tags[0].games, ["celeste"]);
    equal(data.collections[0].games, ["celeste"]);
    equal((await entry("celeste")).hoursPlayed, 2);
  });
  await step("complete at 100%, then replay keeps the completion", async () => {
    await p.goto("/games/celeste");
    await p.click("Celeste is in your library");
    await p.click("100% completed");
    await p.until(`document.querySelector(".banner .libctl").innerText.includes("100%")`);
    await p.click("Celeste is in your library");
    await p.click("Replaying");
    await p.until(`document.querySelector(".banner .libctl").innerText.includes("Replaying")`);
    const e = await entry("celeste");
    equal(
      [e.status, e.replaying, e.runs[0].kind, e.runs[0].completed],
      ["CURRENTLY_PLAYING", true, "FULL", true],
    );
    await p.goto("/my-library?shelf=replaying");
    await p.see("1 of 1");
    await p.goto("/my-library?shelf=full");
    await p.see("1 of 1");
  });
  await step("removing and Undo bring back tags, collection and replay", async () => {
    const before = [await entry("celeste"), await shelf()];
    await p.goto("/my-library");
    await p.click("Celeste is in your library", ".shelf");
    await p.click("Remove");
    await p.until(`!document.querySelector(".shelf-row")`);
    equal((await shelf()).collections[0].games, []);
    await p.click("Undo", "body");
    await p.until(`!!document.querySelector(".shelf-row")`);
    equal([await entry("celeste"), await shelf()], before);
  });
  await step("select, change many at once and see what failed", async () => {
    for (const slug of ["hades", "stray", "inside"]) {
      await must(p, "POST", "/library", { gameSlug: slug, status: "PLAN_TO_PLAY" });
    }
    await p.goto("/my-library?status=PLAN_TO_PLAY");
    await p.click("Select", ".shelf-tools");
    await p.click("Select the 3 shown");
    await p.see("3 games selected");
    await p.fill("Change to make", "OWNED:YES");
    await p.click("Change 3 games");
    await p.see("Changed 3 games");
    await p.goto("/my-library?shelf=backlog");
    await p.see("3 of 4");
  });
  await step("grid view is remembered", async () => {
    await p.click("Show as a grid");
    await p.until(`document.querySelectorAll(".mylib .grid .gcard").length === 3`);
    await p.goto("/my-library");
    await p.until(`document.querySelectorAll(".mylib .grid .gcard").length === 4`);
    await p.click("Show as a list");
  });
  await step("order a collection with the keyboard", async () => {
    const { collections } = await shelf();
    await must(p, "POST", "/me/bulk", {
      games: ["hades", "stray"],
      action: "COLLECT",
      value: String(collections[0].id),
    });
    await p.goto("/my-library?view=collections");
    await p.click("Mountains");
    await p.eval(`document.querySelector('[aria-label="Move Stray up"]').focus()`);
    await p.press("Enter");
    await p.until(`document.querySelector(".order li:nth-child(2)").innerText.includes("Stray")`);
    await p.until(async () => {
      const data = await (await fetch("/api/me/shelf")).json();
      return data.collections[0].games.join() === "celeste,stray,hades";
    }, "the order to be stored");
  });
  await step("deleting the collection keeps the games", async () => {
    await p.click("Delete this collection");
    await p.click("Delete the collection");
    await p.see("A collection is a list");
    equal((await must(p, "GET", "/library")).length, 4);
  });
  await step("import a file twice without doubling anything", async () => {
    const csv =
      "title,status,hours,notes\\nCeleste,COMPLETED,99,From a file\\nDark Souls Remas,COMPLETED,5,\\nTunic,COMPLETED,12,Loved it\\nNo Such Game,COMPLETED,1,";
    const choose = () =>
      p.eval(`(() => {
        const input = document.querySelector('input[type="file"]');
        const files = new DataTransfer();
        files.items.add(new File(["${csv}"], "games.csv", { type: "text/csv" }));
        input.files = files.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      })()`);
    await p.goto("/my-library?view=files");
    await p.see("Bring a list in");
    await choose();
    await p.see("This would happen with games.csv");
    await p.see("1 need a choice");
    await p.click("Import 2 games");
    await p.see("Done");
    const hours = (await entry("celeste")).hoursPlayed;
    equal([hours, (await entry("tunic")).hoursPlayed], [2, 12], "own hours stay");
    equal((await entry("celeste")).notes, "From a file", "the empty note is filled in");
    await choose();
    await p.see("Nothing to import");
    equal((await must(p, "GET", "/library")).length, 5);
  });
  await step("another player in the same browser sees none of it", async () => {
    await logout(p);
    await p.until(`location.pathname === "/"`);
    const two = await player(p, newName("lib"));
    await p.goto("/my-library");
    await p.see(two.name);
    await p.see("Nothing here yet");
    ok(!(await p.text()).includes("From a file"), "the last player's notes are gone");
    await must(p, "POST", "/library", { gameSlug: "celeste", status: "DROPPED" });
    p.ignore.push(/^40[04] /);
    equal((await p.api("POST", "/library/tunic/restore")).status, 404);
    equal((await p.api("PATCH", "/library/hades", { notes: "x" })).status, 404);
    await must(p, "POST", "/auth/logout");
    await login(p, one.email);
    equal((await entry("celeste")).status, "CURRENTLY_PLAYING");
  });
}
