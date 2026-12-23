import { PASSWORD, equal, logout, must, newName } from "../players.mjs";

// The journey the site always had: find a game, sign in from it, track it, come back.
export default async function ({ page, step }) {
  const p = await page();
  const name = newName("track");
  await step("a visitor is sent to log in and keeps the way back", async () => {
    await p.goto("/games/hades");
    await p.click("Log in to track it");
    await p.until(`location.search.includes("next=%2Fgames%2Fhades")`);
  });
  await step("registering returns to the game", async () => {
    await p.click("Create");
    await p.fill("Username", name);
    await p.fill("Email", `${name}@example.com`);
    await p.fill("Password", PASSWORD);
    await p.fill("Confirm", PASSWORD);
    await p.eval("document.querySelector('form').requestSubmit()");
    await p.until(`location.pathname.endsWith("/games/hades")`);
  });
  await step("add as Playing", async () => {
    await p.click("Add Hades to my library");
    await p.click("Playing");
    await p.until(`!!document.querySelector(".banner .libctl.st-playing")`);
  });
  await step("40 hours and a note", async () => {
    await p.goto("/my-library");
    await p.click("Edit hours and notes for Hades");
    await p.fill("Hours played", "40");
    await p.fill("Notes", "Heat 8 with the bow");
    await p.click("Save", "dialog[open] form");
    await p.see("40h");
    await p.goto("/my-library");
    await p.see("Heat 8 with the bow");
    await p.see("40h");
  });
  await step("mark Completed on the game's page", async () => {
    await p.goto("/games/hades");
    await p.click("Hades is in your library");
    await p.click("Completed");
    await p.until(`!!document.querySelector(".banner .libctl.st-completed")`);
    const [entry] = await must(p, "GET", "/library");
    equal([entry.status, entry.hoursPlayed, entry.runs[0].kind], ["COMPLETED", 40, "MAIN"]);
  });
  await step("remove, then Undo brings back the same entry", async () => {
    const before = await must(p, "GET", "/library");
    await p.goto("/my-library");
    await p.click("Hades is in your library", ".shelf");
    await p.click("Remove");
    await p.see("Nothing here yet");
    equal(await must(p, "GET", "/library"), []);
    await p.click("Undo", "body");
    await p.see("Heat 8 with the bow");
    equal(await must(p, "GET", "/library"), before, "library after Undo");
  });
  await step("logging out leaves nothing behind", async () => {
    await logout(p);
    await p.until(`location.pathname === "/"`);
    p.ignore.push(/^401 GET .*\/api\/library$/);
    equal((await p.api("GET", "/library")).status, 401);
    await p.goto("/games/hades");
    await p.see("Log in to track it");
  });
}
