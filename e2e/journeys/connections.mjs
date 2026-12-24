import { PASSWORD, equal, login, must, newName, ok, player } from "../players.mjs";

// Steam, Discord and IGDB as far as they show on the site, against the made-up ones from
// FakeProviders (see "Browser tests" in the README): E2E_FAKE=http://127.0.0.1:8199
export default async function ({ page, step }) {
  const fake = process.env.E2E_FAKE;
  if (!fake) {
    await step("left out: E2E_FAKE isn't set", () => {});
    return;
  }
  const mood = (name) => fetch(`${fake}/mood?${name}`);
  await mood("OK");
  const p = await page();
  p.ignore.push(/4(0[09]|22|29)|502/);
  await player(p, newName("con"));
  await must(p, "POST", "/library", {
    gameSlug: "elden-ring",
    status: "COMPLETED",
    hoursPlayed: 40,
  });
  await must(p, "PATCH", "/library/elden-ring", { notes: "Beat Malenia" });

  await step("Steam is connected on Steam's page, and nothing comes in yet", async () => {
    await p.goto("/account?view=connections");
    await p.see("GameLarp never sees your password");
    await p.click("Connect Steam");
    await p.fill("Current password", PASSWORD, "dialog");
    await p.click("Continue on Steam", "dialog");
    await p.see("Steam is connected");
    await p.see("Connected, nothing imported yet");
    equal((await must(p, "GET", "/library")).length, 1, "games before the import");
  });
  await step("the preview says what would happen, a game can be left out", async () => {
    await p.click("See your games");
    await p.see("Steam lists 6 games. 3 of them can go into your library, 1 is in it already");
    await p.see("1 looks like a game here");
    await p.see("1 isn't on GameLarp");
    await p.click("3 of 3 new games", "dialog");
    await p.click("Stray", "dialog");
    await p.see("2 of 3 new games");
    await p.fill("Games you have played go in as", "Playing", "dialog");
    await p.shot(`${process.env.E2E_SHOTS ?? "."}/import.jpg`);
    await p.click("Add 2 games", "dialog");
    await p.see("2 games added, 1 updated", 20_000);
  });
  await step("hours that differ are a question, notes stay", async () => {
    await p.goto("/my-library?view=games");
    await p.see("Two playtimes to pick from");
    const all = await must(p, "GET", "/library");
    const elden = all.find((entry) => entry.gameSlug === "elden-ring");
    equal([elden.hoursPlayed, elden.notes], [40, "Beat Malenia"], "Elden Ring");
    ok(!all.some((entry) => entry.gameSlug === "stray"), "Stray came in anyway");
  });
  await step("when Steam hides or fails, it says so and keeps the games", async () => {
    await p.goto("/account?view=connections");
    await mood("DOWN");
    await p.click("Update now");
    await p.see("Your games stay as they are. The next try is at", 20_000);
    await mood("HIDDEN");
    await p.click("Update now");
    await p.see('set "Game details" to public', 20_000);
    await mood("OK");
    await p.click("Update now");
    await p.see("Nothing new", 20_000);
    equal((await must(p, "GET", "/library")).length, 3, "games");
  });
  await step("Discord shows on the profile only when asked to", async () => {
    await p.click("Connect Discord");
    await p.fill("Current password", PASSWORD, "dialog");
    await p.click("Continue on Discord", "dialog");
    await p.see("Discord is connected");
    await must(p, "PATCH", "/me/settings", { profileVisibility: "PUBLIC" });
    const { user } = await must(p, "GET", "/auth/me");
    const guest = await page();
    await guest.goto(`/players/${user.username}`);
    await guest.see("Here since");
    ok(!(await guest.text()).includes("Discord"), "the name was shown without asking");
    // Steam, Epic Games, Discord
    await p.click("Show this account on my profile", ".setting:nth-of-type(3)");
    await p.until(
      `document.querySelector(".setting:nth-of-type(3) [role=switch]").ariaChecked === "true"`,
      "the switch to be on",
    );
    await p.shot(`${process.env.E2E_SHOTS ?? "."}/connections.jpg`, { full: true });
    await guest.goto(`/players/${user.username}`);
    await guest.see("Discord: player_");
  });
  await step("disconnecting Steam keeps the games", async () => {
    await p.goto("/account?view=connections");
    await p.click("Disconnect", ".setting:has(.setting-value)");
    await p.see("Your games, hours, notes and history stay");
    await p.click("Disconnect", "dialog");
    await p.see("Steam is disconnected");
    await p.see("Connect Steam");
    equal((await must(p, "GET", "/library")).length, 3, "games");
  });

  const name = newName("st");
  const q = await page();
  q.ignore.push(/4(0[0139]|10)/);
  await step("somebody new comes in with Steam and only picks a name", async () => {
    await q.goto("/login?next=/library");
    await q.see("Or with your email");
    await q.shot(`${process.env.E2E_SHOTS ?? "."}/login.jpg`);
    await q.click("Continue with Steam");
    await q.see("Steam says you're Ada on Steam");
    await q.fill("Username", "no spaces");
    await q.click("Create account");
    await q.see("3 to 20 letters, numbers or underscores.");
    await q.shot(`${process.env.E2E_SHOTS ?? "."}/finish.jpg`);
    await q.fill("Username", name);
    await q.click("Create account");
    await q.see(`Account ready, ${name}`);
    equal(await q.eval("location.pathname"), "/library", "where it leads");
  });
  await step("Steam stays until there is a password", async () => {
    await q.goto("/account?view=connections");
    await q.click("Disconnect", ".setting:has(.setting-value)");
    await q.see("Steam no longer logs you in");
    await q.click("Disconnect", "dialog");
    await q.see("Add an email and a password under Account first");
    await q.goto("/account");
    await q.click("Add them");
    await q.fill("Email", `${name}@example.com`, "dialog");
    await q.fill("New password", PASSWORD, "dialog");
    await q.fill("New password again", PASSWORD, "dialog");
    await q.shot(`${process.env.E2E_SHOTS ?? "."}/add-login.jpg`);
    await q.click("Save", "dialog");
    await q.see(`${name}@example.com`);
    await q.see("Change password");
  });
  await step("the same Steam account comes back to the same player", async () => {
    await fetch(`${fake}/stay`);
    const again = await page();
    await again.goto("/login");
    await again.click("Continue with Steam");
    await again.until(`location.pathname === "/my-library"`, "My Library");
    equal((await must(again, "GET", "/auth/me")).user.username, name, "the player");
    await again.goto("/login?provider=steam&outcome=denied");
    equal(
      await again.eval("location.pathname"),
      "/my-library",
      "the login page of a player who is in",
    );
    const guest = await page();
    await guest.goto("/login?provider=steam&outcome=denied");
    await guest.see("Steam didn't confirm it, so you aren't logged in");
  });

  const email = process.env.E2E_ADMIN;
  if (!email) return;
  const boss = await page();
  await boss.goto("/about");
  await login(boss, email, PASSWORD);
  await step("staff see the title that only looks like a game", async () => {
    await boss.goto("/admin?view=titles");
    await boss.see("Looks like Dark Souls");
    await boss.click("It's Dark Souls");
    await boss.see("No titles here");
    await boss.click("Decided");
    await boss.see("Counts as Dark Souls");
  });
  await step("IGDB fills only the empty fields of a form", async () => {
    await boss.goto("/admin?view=games&game=new");
    await boss.fill("Title", "My own title", ".editor");
    await boss.click("Look it up on IGDB");
    await boss.click("Journey Test Game", "dialog");
    await boss.see("On IGDB");
    await boss.click("Screenshot", ".igdb-pictures");
    await boss.shot(`${process.env.E2E_SHOTS ?? "."}/igdb.jpg`);
    await boss.click("Put it in the form", "dialog");
    await boss.until(
      `document.querySelectorAll(".shots li").length === 1`,
      "the screenshot",
      15_000,
    );
    const values = await boss.eval(
      `["title", "developer", "released", "year"].map((n) => document.querySelector(".editor [name=" + n + "]").value)`,
    );
    equal(values, ["My own title", "Test Studio", "2023-11-14", "2023"], "the form");
  });
}
