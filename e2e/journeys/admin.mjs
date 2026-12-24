import { pick } from "../pictures.mjs";
import { PASSWORD, equal, login, must, newName, ok, player } from "../players.mjs";

// A game from draft to archive, and who may touch it. Needs the email of an administrator whose
// password is the test password (see "Browser tests" in the README): E2E_ADMIN=chief@example.com
export default async function ({ page, step }) {
  const email = process.env.E2E_ADMIN;
  if (!email) {
    await step("left out: E2E_ADMIN isn't set", () => {});
    return;
  }
  const boss = await page();
  await boss.goto("/about");
  await login(boss, email, PASSWORD);
  const guest = await page();
  const slug = newName("journey").replaceAll("_", "-");
  const title = `Journey ${slug.slice(-7)}`;

  await step("a draft is saved, and nobody else sees it", async () => {
    await boss.goto("/admin?view=games");
    await boss.click("Add a game");
    await boss.fill("Title", title, ".editor");
    await boss.fill("Address", slug, ".editor");
    await boss.fill("Tagline", "Made by a test", ".editor");
    await boss.fill(
      "Description",
      "A game that only exists while the browser tests run.",
      ".editor",
    );
    await boss.click("Racing", ".editor");
    await boss.fill("Players", "1-4 (co-op online)", ".editor");
    await boss.fill("Hours for the main game", "12", ".editor");
    await boss.fill("Developer", "Test Studio", ".editor");
    await boss.fill("Platforms", "PC, PS5", ".editor");
    await boss.click("Save draft");
    await boss.see("Draft, players don't see it");
    await guest.goto(`/games/${slug}`);
    await guest.see("Library");
    ok(!(await guest.eval("document.body.innerText")).includes(title), "a guest saw the draft");
    ok(guest.errors.splice(0).join().startsWith("404"), "its address isn't there yet");
  });
  await step("it can't be published without pictures", async () => {
    await boss.click("Publish");
    await boss.until(`!!document.querySelector(".editor .form-error")`, "the reason");
    await pick(boss, "Add it", 600, 900, "#7a3cff");
    await boss.until(`document.querySelectorAll(".editor .pic").length === 1`, "the cover");
    await pick(boss, "Add it", 1920, 800, "#1f8a70");
    await boss.until(`document.querySelectorAll(".editor .pic").length === 2`, "the banner");
    await pick(boss, "Add a screenshot", 1280, 720, "#c0392b");
    await boss.until(`document.querySelectorAll(".shots li").length === 1`, "the screenshot");
  });
  await step("published, it is on the site for everybody", async () => {
    await boss.click("Publish");
    await boss.until(
      `document.querySelector(".editor .meta")?.innerText.startsWith("Published")`,
      "the game to be published",
      15000,
    );
    await guest.goto("/library?genre=racing&pain=all&sort=featured&q=" + encodeURIComponent(title));
    await guest.see(title);
    await guest.goto(`/games/${slug}`);
    await guest.until(
      `[...document.images].some((i) => i.src.includes("/media/") && i.naturalWidth > 0)`,
      "the uploaded picture",
    );
    // Facts further down only appear on the way there.
    await guest.until(`document.body.textContent.includes("Test Studio")`, "the developer");
  });
  await step("a player tracks and reviews it", async () => {
    await player(guest, newName("fan"));
    await must(guest, "POST", "/library", {
      gameSlug: slug,
      status: "CURRENTLY_PLAYING",
      hoursPlayed: 4,
    });
    await must(guest, "POST", `/games/${slug}/reviews`, {
      rating: 4,
      vibe: "🔥 Peak",
      authorName: "fan",
      body: "Short, but it has a banner.",
      containsSpoilers: false,
      asPlayer: false,
    });
    await guest.goto(`/games/${slug}`);
    await guest.see("it has a banner");
  });
  await step("a player can't write to the catalog", async () => {
    for (const [method, path] of [
      ["POST", "/admin/games"],
      ["POST", `/admin/games/${slug}/archive`],
      ["PUT", "/admin/home"],
      ["GET", "/admin/messages"],
      ["GET", "/staff/reports"],
    ]) {
      const { status } = await guest.api(method, path, method === "GET" ? null : {});
      equal(status, 403, `${method} ${path}`);
    }
    await guest.goto("/admin");
    await guest.see("Nothing here");
    ok(!(await guest.has("Admin", ".nav")), "a player sees the admin link");
    guest.ignore.push(/403/);
  });
  await step("archived, it leaves the lists and keeps its history", async () => {
    await boss.goto(`/admin?view=games&game=${slug}`);
    await boss.click("Archive it");
    await boss.fill("Reason, for the log", "The test is over");
    await boss.click("Archive it", "dialog[open]");
    await boss.see("Archived, only players who have it see it");
    await guest.goto("/library?genre=all&pain=all&sort=featured&q=" + encodeURIComponent(title));
    await guest.see("0 games").catch(() => guest.see("Nothing"));
    await guest.goto(`/games/${slug}`);
    await guest.see("No longer in the catalog");
    await guest.see("it has a banner");
    equal((await must(guest, "GET", "/library"))[0].hoursPlayed, 4);
    boss.ignore.push(/400/);
  });
  await step("the log says who did what", async () => {
    await boss.goto("/admin?view=log");
    await boss.see("archived");
    await boss.see("The test is over");
  });
}
