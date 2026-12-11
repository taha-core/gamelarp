// End-to-end check of a running GameLarp server, used by CI against a throwaway database:
// pages and images, security headers, CSRF, accounts, the library and reviews.
// It creates a test account, library entry and review, so don't point it at the real site.
//
//   node .github/smoke-test.mjs http://127.0.0.1:8090
const base = (process.argv[2] ?? "http://127.0.0.1:8090").replace(/\/$/, "");
const id = Date.now().toString(36).slice(-6);
const username = `ci_${id}`;
const email = `ci_${id}@example.com`;
const password = "Smoke-Test-2026";
const reviewBody = `Automated deployment check ${id}. Please ignore this review. 🎮`;

const cookies = new Map();
let failed = 0;

async function call(method, path, { json, form, csrf = true } = {}) {
  const headers = { Accept: "application/json, text/html" };
  if (cookies.size) headers.Cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  if (method !== "GET" && csrf && cookies.has("XSRF-TOKEN")) {
    headers["X-XSRF-TOKEN"] = decodeURIComponent(cookies.get("XSRF-TOKEN"));
  }
  let body;
  if (json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(json);
  } else if (form !== undefined) {
    body = new URLSearchParams(form);
  }
  const res = await fetch(base + path, { method, headers, body, redirect: "manual" });
  for (const line of res.headers.getSetCookie()) {
    const pair = line.split(";")[0];
    const at = pair.indexOf("=");
    const name = pair.slice(0, at);
    const value = pair.slice(at + 1);
    if (value === "" || /max-age=0/i.test(line)) cookies.delete(name);
    else cookies.set(name, value);
  }
  const text = await res.text();
  let data = text;
  try {
    data = JSON.parse(text);
  } catch {
    // Not JSON: keep the text.
  }
  return { status: res.status, headers: res.headers, data, text };
}

function check(name, ok, detail = "") {
  if (ok) console.log(`  ok    ${name}`);
  else {
    failed++;
    console.log(`  FAIL  ${name}${detail ? `\n        ${detail}` : ""}`);
  }
}

console.log(`GameLarp smoke test against ${base}`);

// --- Pages and files ---------------------------------------------------------------------------
let r = await call("GET", "/");
check("home page loads", r.status === 200 && r.text.includes("</html>"), `HTTP ${r.status}`);
check("pages send a Content-Security-Policy", Boolean(r.headers.get("content-security-policy")));
check("pages set no cookies", !r.headers.get("set-cookie"));
r = await call("GET", "/games/hades");
check(
  "a game page loads (single-page app route)",
  r.status === 200 && r.text.includes("</html>"),
  `HTTP ${r.status}`,
);
r = await call("GET", "/images/hades/cover.jpg");
check(
  "game art is served",
  r.status === 200 && r.headers.get("content-type") === "image/jpeg",
  `HTTP ${r.status}`,
);

// --- Logged out --------------------------------------------------------------------------------
r = await call("GET", "/api/auth/me");
check("session check says logged out", r.status === 200 && r.data.authenticated === false, r.text);
check("session check sets the XSRF-TOKEN cookie", cookies.has("XSRF-TOKEN"));
r = await call("GET", "/api/library");
check("library needs a login (401)", r.status === 401, `HTTP ${r.status}`);
r = await call("POST", "/api/contact", {
  json: { name: "CI", email, message: "Hello there" },
  csrf: false,
});
check("a change without the CSRF header is refused (403)", r.status === 403, `HTTP ${r.status}`);

// --- Accounts ----------------------------------------------------------------------------------
r = await call("POST", "/api/auth/register", {
  json: { username, email, password, confirmPassword: password },
});
check(
  "register a new account (201)",
  r.status === 201 && r.data.username === username,
  `HTTP ${r.status} ${r.text}`,
);
r = await call("POST", "/api/auth/register", {
  json: {
    username: username.toUpperCase(),
    email: `x${email}`,
    password,
    confirmPassword: password,
  },
});
check("usernames are unique ignoring case (409)", r.status === 409, `HTTP ${r.status} ${r.text}`);
r = await call("POST", "/api/auth/register", {
  json: {
    username: `${username}x`,
    email: email.toUpperCase(),
    password,
    confirmPassword: password,
  },
});
check("emails are unique ignoring case (409)", r.status === 409, `HTTP ${r.status} ${r.text}`);
r = await call("POST", "/api/auth/login", { form: { email, password: "Wrong-Password-1" } });
check("a wrong password is refused (401)", r.status === 401, `HTTP ${r.status}`);
r = await call("POST", "/api/auth/login", { form: { email: email.toUpperCase(), password } });
check(
  "log in (email ignores case)",
  r.status === 200 && r.text.includes(username),
  `HTTP ${r.status} ${r.text}`,
);
r = await call("GET", "/api/auth/me");
check(
  "session check says logged in",
  r.data.authenticated === true && r.data.user?.username === username,
  r.text,
);

// --- Library -----------------------------------------------------------------------------------
r = await call("POST", "/api/library", {
  json: {
    gameSlug: "hades",
    status: "CURRENTLY_PLAYING",
    hoursPlayed: 12,
    notes: "Escaped once 🔥",
  },
});
check("add a game to the library (201)", r.status === 201, `HTTP ${r.status} ${r.text}`);
r = await call("POST", "/api/library", { json: { gameSlug: "hades", status: "COMPLETED" } });
check("adding it twice is refused (409)", r.status === 409, `HTTP ${r.status} ${r.text}`);
r = await call("POST", "/api/library", { json: { gameSlug: "not-a-game", status: "COMPLETED" } });
check("an unknown game is refused (404)", r.status === 404, `HTTP ${r.status} ${r.text}`);
r = await call("POST", "/api/library", {
  json: { gameSlug: "balatro", status: "PLAN_TO_PLAY", hoursPlayed: 10000 },
});
check("hours over 9999 are refused (400)", r.status === 400, `HTTP ${r.status} ${r.text}`);
r = await call("PATCH", "/api/library/hades", { json: { status: "COMPLETED", hoursPlayed: 40 } });
check("update a library entry", r.status === 200, `HTTP ${r.status} ${r.text}`);
r = await call("GET", "/api/library");
const entry = Array.isArray(r.data) ? r.data.find((e) => e.gameSlug === "hades") : undefined;
check(
  "the library returns the saved entry, emoji intact",
  r.data.length === 1 &&
    entry?.status === "COMPLETED" &&
    entry.hoursPlayed === 40 &&
    entry.notes === "Escaped once 🔥",
  r.text,
);

// --- Reviews -----------------------------------------------------------------------------------
r = await call("POST", "/api/games/hades/reviews", {
  json: {
    rating: 5,
    vibe: "🔥 Peak",
    authorName: username,
    hoursPlayed: 40,
    body: reviewBody,
    containsSpoilers: false,
  },
});
check("post a review (201)", r.status === 201, `HTTP ${r.status} ${r.text}`);
r = await call("GET", "/api/games/hades/reviews");
const review = Array.isArray(r.data) ? r.data.find((x) => x.body === reviewBody) : undefined;
check("the review is listed, emoji intact", review?.vibe === "🔥 Peak", r.text.slice(0, 300));
r = await call("POST", "/api/contact", {
  json: { name: "CI", email, message: "Deployment check, please ignore." },
});
check("send a contact message", r.status >= 200 && r.status < 300, `HTTP ${r.status} ${r.text}`);

// --- Log out -----------------------------------------------------------------------------------
r = await call("POST", "/api/auth/logout");
check("log out", r.status === 200, `HTTP ${r.status} ${r.text}`);
r = await call("GET", "/api/library");
check("the library needs a login again (401)", r.status === 401, `HTTP ${r.status}`);

console.log(failed ? `\n${failed} check(s) failed.` : "\nAll checks passed.");
process.exit(failed ? 1 : 0);
