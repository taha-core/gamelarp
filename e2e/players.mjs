export const PASSWORD = "Test-Player-1";
export const equal = (actual, expected, what = "value") => {
  const [a, b] = [JSON.stringify(actual), JSON.stringify(expected)];
  if (a !== b) throw new Error(`${what}: expected ${b}, got ${a}`);
};
export const ok = (value, what) => {
  if (!value) throw new Error(what);
};

/** A name nobody has used in this database yet. */
export const newName = (start) =>
  `${start}_${Date.now().toString(36).slice(-6)}${Math.floor(Math.random() * 1296).toString(36)}`;

/** Makes an account through the API and logs in with it, for journeys about something else. */
export async function player(tab, name = newName("p")) {
  const email = `${name}@example.com`;
  if (!(await tab.eval("location.href")).startsWith("http")) await tab.goto("/about");
  const made = await tab.api("POST", "/auth/register", {
    username: name,
    email,
    password: PASSWORD,
    confirmPassword: PASSWORD,
  });
  equal(made.status, 201, `register ${name}: ${JSON.stringify(made.data)}`);
  await login(tab, email);
  return { name, email };
}

export async function login(tab, email, password = PASSWORD) {
  const status = await tab.eval(
    async (email, password) => {
      // Logging out takes the token along; asking for the session brings a new one.
      if (!document.cookie.includes("XSRF-TOKEN=")) await fetch("/api/auth/me");
      const token = decodeURIComponent(/XSRF-TOKEN=([^;]+)/.exec(document.cookie)?.[1] ?? "");
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: {
          "X-XSRF-TOKEN": token,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ email, password }),
      });
      return res.status;
    },
    email,
    password,
  );
  equal(status, 200, `log in as ${email}`);
}

export async function must(tab, method, path, json) {
  const answer = await tab.api(method, path, json);
  if (answer.status >= 400) {
    throw new Error(`${method} ${path}: ${answer.status} ${JSON.stringify(answer.data)}`);
  }
  return answer.data;
}

/** Logs out with the button in the header's account menu, which only opens on hover or focus. */
export async function logout(tab) {
  await tab.eval(
    `[...document.querySelectorAll(".nav .sub button")].find((b) => b.innerText.includes("Log out") || b.textContent.includes("Log out")).click()`,
  );
  await tab.see("Log in");
}
