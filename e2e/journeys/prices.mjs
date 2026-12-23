import { equal, must, newName, ok, player } from "../players.mjs";

// Prices, their history and alerts, with made-up stores from FakeProviders (see "Browser tests" in
// the README): E2E_FAKE=http://127.0.0.1:8199
export default async function ({ page, step }) {
  const fake = process.env.E2E_FAKE;
  if (!fake) {
    await step("left out: E2E_FAKE isn't set", () => {});
    return;
  }
  const sell = (price) => fetch(`${fake}/sell?${price}`);
  const shots = process.env.E2E_SHOTS ?? ".";
  await sell("24.99");
  const guest = await page();
  const p = await page();
  p.ignore.push(/4(0[09]|22)/);
  await player(p, newName("buy"));
  await must(p, "PATCH", "/me/settings", { region: "US" });

  await step("a guest sees stores, the usual price and where it comes from", async () => {
    await guest.goto("/games/hades");
    await guest.see("What it costs");
    await guest.see("IsThereAnyDeal");
    await guest.see("Log in for price alerts");
    await guest.see("Lowest seen");
    ok(!(await guest.text()).includes("$0"), "a zero price is on the page");
  });
  await step("another country has its own prices, and stays picked", async () => {
    await must(p, "PATCH", "/me/settings", { region: "PK" });
    await guest.until(
      `fetch("/api/prices?region=PK").then((r) => r.json()).then((all) => all.state === "READY")`,
      "Pakistan to be read",
      60_000,
    );
    await must(p, "PATCH", "/me/settings", { region: "US" });
    await guest.goto("/games/hades");
    await guest.fill("Country", "Pakistan", ".game-prices");
    await guest.see("$4.99");
    await guest.goto("/games/hades#prices");
    await guest.see("$4.99");
    await guest.shot(`${shots}/prices-guest.jpg`, { full: true });
  });
  await step("a target price is saved from the game's page", async () => {
    await p.goto("/games/hades");
    await p.click("Price alert", ".game-prices");
    await p.fill("Tell me when", "It costs this or less", "dialog");
    await p.fill("Price in USD", "14.99", "dialog");
    await p.shot(`${shots}/price-alert.jpg`);
    await p.click("Save the alert", "dialog");
    await p.see("Alert saved");
    const [alert] = await must(p, "GET", "/me/alerts");
    equal([alert.gameSlug, alert.kind, alert.threshold], ["hades", "TARGET", 1499], "the alert");
  });
  await step("the price falls under it: one message, which leads to the prices", async () => {
    await sell("12.49");
    const deals = async () =>
      (await must(p, "GET", "/me/notifications")).items.filter((n) => n.category === "DEALS");
    const end = Date.now() + 60_000;
    while ((await deals()).length === 0) {
      ok(Date.now() < end, "no message came");
      await new Promise((done) => setTimeout(done, 1000));
    }
    // Two more looks at the same price.
    await new Promise((done) => setTimeout(done, 22_000));
    equal((await deals()).length, 1, "messages");
    await p.goto("/account?view=notifications");
    await p.click("Hades is $12.49 at Steam");
    await p.see("50% off");
    await p.see("Lowest seen: $12.49");
    await p.shot(`${shots}/prices-player.jpg`, { full: true });
  });
  await step("the library filters by what is on sale and sorts by price", async () => {
    await p.goto("/library?price=sale");
    await p.see("Hades");
    ok(!(await p.text()).includes("Celeste"), "Celeste isn't on sale");
    await p.goto("/library?sort=price");
    await p.until(
      `document.querySelector(".library .gcard a, .library li a")?.getAttribute("href")?.endsWith("/hades")`,
      "the cheapest game to be first",
    );
  });
  await step("alerts can be edited, muted and deleted in the account", async () => {
    await p.goto("/account?view=alerts");
    await p.see("At $14.99 or less");
    await p.see("true right now");
    await p.click("Edit", ".alerts");
    await p.fill("Price in USD", "9.99", ".alerts");
    await p.click("Save", ".alerts");
    await p.see("At $9.99 or less");
    await p.click("Mute", ".alerts");
    await p.see("United States, muted");
    await p.fill("Tell me when", "It is at least this much off");
    await p.fill("Percent off", "50");
    await p.click("Save the alert");
    await p.see("At least 50% off");
    await p.shot(`${shots}/alerts.jpg`, { full: true });
    await p.click("Delete", ".alerts li:last-child");
    await p.see("Your wishlist");
    equal((await must(p, "GET", "/me/alerts")).length, 1, "alerts");
  });
  await sell("24.99");
}
