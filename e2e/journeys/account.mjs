import { createHmac } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { sleep } from "../browser.mjs";
import { PASSWORD, equal, login, must, newName, ok, player } from "../players.mjs";

const NEW_PASSWORD = "Another-One-2";

/** The code an authenticator app shows for this secret now. */
function appCode(secret) {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret].map((c) => letters.indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g).map((byte) => parseInt(byte, 2)));
  const time = Buffer.alloc(8);
  time.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const hash = createHmac("sha1", key).update(time).digest();
  const at = hash[19] & 15;
  return String((hash.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** The newest link of a kind in the mails written for an address (MAIL_MODE=folder). */
async function link(email, kind) {
  const folder = process.env.E2E_MAIL;
  for (let i = 0; i < 40; i++) {
    const found = readdirSync(folder)
      .sort()
      .reverse()
      .slice(0, 40)
      .map((name) => readFileSync(`${folder}/${name}`, "utf8"))
      .filter((mail) => mail.startsWith(`To: ${email}`))
      .map((mail) => new RegExp(`(/${kind}\\?token=\\S+)`).exec(mail)?.[1])
      .find(Boolean);
    if (found) return found;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No mail with a /${kind} link for ${email}`);
}

// The life of an account. Reads the mails a local server writes to files, so it needs that folder:
// E2E_MAIL=<data dir>/mail
export default async function ({ page, step }) {
  if (!process.env.E2E_MAIL) {
    await step("left out: E2E_MAIL isn't set", () => {});
    return;
  }
  const p = await page();
  const one = await player(p, newName("acc"));
  p.ignore.push(/4(0[013]|10)/);
  let codes;

  await step("the email is confirmed with its link, once", async () => {
    const path = await link(one.email, "verify");
    await p.goto(path);
    await p.click("Confirm");
    await p.see("Confirmed");
    equal((await must(p, "GET", "/me/account")).user.emailVerified, true);
    await p.goto(path);
    await p.click("Confirm");
    await p.until(`!!document.querySelector(".form-error, [role=alert]")`, "the refusal");
  });
  await step("a new address counts only once it is confirmed", async () => {
    const next = `new_${one.email}`;
    await p.goto("/account");
    await p.click("Change", "main .settings > :nth-child(2)");
    await p.fill("New email", next);
    await p.fill("Current password", PASSWORD);
    await p.press("Enter");
    await p.see(next);
    equal((await must(p, "GET", "/me/account")).user.email, one.email, "the old one still counts");
    await p.goto(await link(next, "verify"));
    await p.click("Confirm");
    await p.see("Confirmed");
    equal((await must(p, "GET", "/me/account")).user.email, next);
    one.email = next;
  });
  await step("two-factor login with a recovery code that works once", async () => {
    await p.goto("/account?view=security");
    await p.click("Set it up");
    await p.fill("Current password", PASSWORD);
    await p.click("Continue");
    await p.until(`!!document.querySelector("dialog .qr")`, "the QR code");
    const secret = await p.eval(`document.querySelector("dialog code").innerText`);
    await p.fill("The code the app shows", appCode(secret.replaceAll(" ", "")));
    await p.click("Turn it on");
    await p.until(`document.querySelectorAll("dialog .codes li").length > 5`, "the codes");
    codes = await p.eval(
      `[...document.querySelectorAll("dialog .codes li")].map((li) => li.innerText.trim())`,
    );
    await p.click("I kept them");
    await must(p, "POST", "/auth/logout");
    await p.goto("/login");
    await p.fill("Email", one.email);
    await p.fill("Password", PASSWORD);
    await p.press("Enter");
    await p.fill("Code", "000000");
    await p.press("Enter");
    await p.until(`!!document.querySelector(".form-error")`, "the refusal");
    await p.fill("Code", codes[0]);
    await p.press("Enter");
    await p.until(`location.pathname !== "/login"`, "to be logged in");
    await must(p, "POST", "/auth/logout");
    await p.goto("/login");
    await p.fill("Email", one.email);
    await p.fill("Password", PASSWORD);
    await p.press("Enter");
    await p.fill("Code", codes[0]);
    await p.press("Enter");
    await p.until(`!!document.querySelector(".form-error")`, "the used code to be refused");
    await p.fill("Code", codes[1]);
    await p.press("Enter");
    await p.until(`location.pathname !== "/login"`, "to be logged in");
  });
  await step("a forgotten password: other devices are logged out, the link dies", async () => {
    const other = await page();
    await other.goto("/login?tab=forgot");
    await other.fill("Email", one.email);
    await other.click("Send the link");
    const path = await link(one.email, "reset");
    await other.goto(path);
    await other.fill("New password", NEW_PASSWORD);
    await other.fill("New password again", NEW_PASSWORD);
    await other.press("Enter");
    await other.until(`location.pathname === "/login"`, "the login page");
    equal((await p.api("GET", "/library")).status, 401, "the old session");
    await other.goto(path);
    await other.fill("New password", PASSWORD);
    await other.fill("New password again", PASSWORD);
    await other.press("Enter");
    await other.until(`!!document.querySelector(".form-error")`, "the used link to be refused");
    other.ignore.push(/4(0[013]|10)/);
  });
  await step("settings follow the account to another browser", async () => {
    await p.goto("/login");
    await p.fill("Email", one.email);
    await p.fill("Password", NEW_PASSWORD);
    await p.press("Enter");
    await p.fill("Code", codes[2]);
    await p.press("Enter");
    await p.until(`location.pathname !== "/login"`, "to be logged in");
    await must(p, "PATCH", "/me/settings", { timezone: "Asia/Karachi" });
    await p.goto("/account?view=settings");
    await p.click("Neon", ".settings");
    // The page asks the server right after the click.
    for (let i = 0; i < 20 && (await must(p, "GET", "/me/settings")).theme !== "neon"; i++)
      await sleep(100);
    await p.eval("localStorage.clear()");
    await p.goto("/account?view=settings");
    await p.until(`document.documentElement.dataset.look === "neon"`, "the look they picked");
    const settings = await must(p, "GET", "/me/settings");
    equal([settings.theme, settings.timezone], ["neon", "Asia/Karachi"]);
  });
  await step("the export has what is theirs, the deletion takes it away", async () => {
    await must(p, "POST", "/library", {
      gameSlug: "stray",
      status: "CURRENTLY_PLAYING",
      hoursPlayed: 2,
    });
    const file = JSON.stringify(await must(p, "GET", "/me/account/export"));
    ok(file.includes("stray") && file.includes(one.email), "the export misses something");
    ok(!/password_?hash|totp|secret|bcrypt|\$2[aby]\$/i.test(file), "the export has a secret");
    await p.goto("/account?view=data");
    await p.click("Delete my account");
    await p.fill(`Type ${one.name} to confirm`, one.name);
    await p.fill("Current password", NEW_PASSWORD);
    await p.fill("Code", codes[3]);
    await p.click("Delete", "dialog[open] .form-end");
    await p.see("Your account is deleted");
    await login(p, one.email, NEW_PASSWORD).then(
      () => ok(false, "the account still works"),
      () => {},
    );
  });
}
