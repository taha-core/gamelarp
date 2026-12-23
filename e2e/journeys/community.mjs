import { equal, must, newName, ok, player } from "../players.mjs";

// Two players meet, talk, and one of them has enough.
export default async function ({ page, step }) {
  const [ann, bob] = [await page(), await page()];
  const [a, b] = [await player(ann, newName("ann")), await player(bob, newName("bob"))];

  await step("profiles are private until their owner opens them", async () => {
    await bob.goto(`/players/${a.name}`);
    await bob.see("No player here");
    await ann.goto("/account?view=privacy");
    await ann.until(
      `!!document.querySelector("main fieldset, main [role=radiogroup], main select")`,
    );
    await must(ann, "PATCH", "/me/settings", {
      profileVisibility: "PUBLIC",
      activityVisibility: "FRIENDS",
      collectionVisibility: "FRIENDS",
    });
    await must(bob, "PATCH", "/me/settings", { profileVisibility: "PUBLIC" });
    await bob.goto(`/players/${a.name}`);
    await bob.see("Ask to be friends");
    for (const tab of [ann, bob]) tab.ignore.push(/404/);
  });
  await step("asking and accepting makes friends", async () => {
    await bob.click("Ask to be friends");
    await bob.click("Send", "dialog[open]");
    await bob.see("Take the request back");
    await ann.goto("/community?view=people");
    await ann.click(`Accept: ${b.name}`);
    await ann.see("Friends since");
    await bob.goto(`/players/${a.name}`);
    await bob.until(`!!document.querySelector(".friends")`, "the word Friends");
  });
  await step("what a friend plays shows up in the feed", async () => {
    await must(ann, "POST", "/library", {
      gameSlug: "hades",
      status: "CURRENTLY_PLAYING",
      hoursPlayed: 3,
    });
    await bob.goto("/community");
    await bob.see("Playing now");
    await bob.see("Hades");
  });
  await step("a discussion with a hidden spoiler and an answer", async () => {
    await ann.goto("/games/hades");
    await ann.click("Start a discussion");
    await ann.fill("Title", `Who dies first ${a.name.slice(-4)}`);
    await ann.fill("What you want to say", "Everybody does, that is the point of the game.");
    await ann.click("It has spoilers", ".thread-form");
    await ann.click("Start the discussion");
    await ann.until(`location.pathname.startsWith("/community/")`, "the discussion's page");
    const path = await ann.eval("location.pathname");
    await bob.goto(path);
    await bob.see("This one has spoilers");
    ok(!(await bob.eval("document.body.innerText")).includes("that is the point"), "spoiler shown");
    await bob.click("This one has spoilers");
    await bob.see("that is the point");
    await bob.fill("Your answer", "Zagreus. Every single time.");
    await bob.click("Answer");
    await bob.see("Every single time");
    await ann.goto("/account?view=notifications");
    await ann.see(b.name);
  });
  await step("a shared collection closes for everybody at once", async () => {
    const shelf = await must(ann, "POST", "/me/collections", { name: "Sofa nights" });
    const { id } = shelf.collections.find((c) => c.name === "Sofa nights");
    await must(ann, "POST", "/me/bulk", { games: ["cuphead"], action: "COLLECT", value: `${id}` });
    const shared = await must(ann, "PUT", `/me/collections/${id}/share`, { shared: true });
    const path = `/shared/${shared.collections.find((c) => c.id === id).shareToken}`;
    await bob.goto(path);
    await bob.see("Sofa nights");
    await bob.see("Cuphead");
    await must(ann, "PUT", `/me/collections/${id}/share`, { shared: false });
    await bob.goto(path);
    await bob.gone("Sofa nights");
  });
  await step("blocking ends all of it, in both directions", async () => {
    await ann.goto(`/players/${b.name}`);
    await ann.click("More for this player");
    await ann.click("Block");
    if (await ann.has("Block", "dialog[open]")) await ann.click("Block", "dialog[open]");
    await ann.until(async () => {
      const res = await fetch("/api/me/people");
      return (await res.json()).blocked.length === 1;
    }, "the block to be stored");
    await bob.goto(`/players/${a.name}`);
    await bob.gone("Friends");
    await bob.goto("/community");
    await bob.see("Community");
    ok(
      !(await bob.eval(`document.querySelector("main").innerText`)).includes(a.name),
      "still there",
    );
    equal((await bob.api("GET", `/players/${a.name}`)).status, 404);
  });
}
