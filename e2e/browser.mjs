// A small driver for headless Chrome or Edge over the DevTools protocol, so the browser tests need
// no extra packages. Set CHROME to the browser's path if it isn't in one of the usual places.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BROWSERS = [
  process.env.CHROME,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function launch({ motion = true } = {}) {
  const exe = BROWSERS.find((path) => path && existsSync(path));
  if (!exe) throw new Error("No Chrome or Edge found. Set CHROME to its path.");
  const profile = mkdtempSync(join(tmpdir(), "gamelarp-e2e-"));
  const child = spawn(
    exe,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--disable-extensions",
      "--disable-component-update",
      "--disable-background-networking",
      "--disable-sync",
      "--mute-audio",
      // Tabs that aren't in front would run slower, or not at all.
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
      "--disable-background-timer-throttling",
      "--hide-scrollbars",
      motion ? "--force-prefers-no-reduced-motion" : "--force-prefers-reduced-motion",
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  const endpoint = await new Promise((resolve, reject) => {
    let text = "";
    const timer = setTimeout(() => reject(new Error(`Browser did not start: ${text}`)), 30_000);
    child.stderr.on("data", (chunk) => {
      text += chunk;
      const match = /DevTools listening on (ws:\S+)/.exec(text);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
  });
  const socket = new WebSocket(endpoint);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let lastId = 0;
  const waiting = new Map();
  const listeners = new Set();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const { resolve, reject } = waiting.get(message.id);
      waiting.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    } else for (const listener of listeners) listener(message);
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++lastId;
      waiting.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });

  /** Opens a tab. Pages from different contexts share no cookies or storage, like two browsers. */
  async function page({ width = 1440, height = 900, phone = false, context } = {}) {
    const browserContextId =
      context ?? (await send("Target.createBrowserContext")).browserContextId;
    const { targetId } = await send("Target.createTarget", {
      url: "about:blank",
      browserContextId,
    });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const call = (method, params) => send(method, params, sessionId);
    const tab = {
      context: browserContextId,
      errors: [],
      requests: [],
      // The router doesn't catch this one. It only means that a quick second click cut an animation short.
      ignore: [/AbortError: Transition was skipped/],
    };
    const urls = new Map();
    listeners.add((message) => {
      if (message.sessionId !== sessionId) return;
      const { method, params } = message;
      if (method === "Runtime.exceptionThrown") {
        const { exception, text } = params.exceptionDetails;
        tab.errors.push(`exception: ${exception?.description ?? text}`);
      } else if (method === "Runtime.consoleAPICalled" && params.type === "error") {
        tab.errors.push(`console: ${params.args.map((a) => a.value ?? a.description).join(" ")}`);
      } else if (method === "Runtime.consoleAPICalled" && params.type === "warning") {
        // An animation of something that isn't there.
        const line = params.args.map((a) => a.value ?? a.description).join(" ");
        if (line.includes("GSAP target")) tab.errors.push(`console: ${line}`);
      } else if (method === "Network.requestWillBeSent") {
        const { url, method: verb } = params.request;
        urls.set(params.requestId, `${verb} ${url}`);
        tab.requests.push({ verb, url, type: params.type });
      } else if (method === "Network.responseReceived" && params.response.status >= 400) {
        const line = `${params.response.status} ${urls.get(params.requestId)}`;
        tab.errors.push(line);
      } else if (method === "Page.javascriptDialogOpening") {
        void call("Page.handleJavaScriptDialog", { accept: true });
      }
    });
    await Promise.all([call("Page.enable"), call("Runtime.enable"), call("Network.enable")]);
    // Tabs run side by side, and each has to believe it is the one in front.
    await call("Emulation.setFocusEmulationEnabled", { enabled: true });

    tab.size = (w, h, mobile = false) =>
      call("Emulation.setDeviceMetricsOverride", {
        width: w,
        height: h,
        deviceScaleFactor: 1,
        mobile,
      });
    await tab.size(width, height, phone);
    if (phone) await call("Emulation.setTouchEmulationEnabled", { enabled: true });
    tab.call = call;

    tab.eval = async (code, ...args) => {
      const expression =
        typeof code === "function"
          ? `(${code})(${args.map((a) => JSON.stringify(a)).join(",")})`
          : code;
      const { result, exceptionDetails } = await call("Runtime.evaluate", {
        expression,
        awaitPromise: true,
        returnByValue: true,
        userGesture: true,
      });
      if (exceptionDetails) {
        throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      }
      return result.value;
    };
    /** Waits until the code gives something truthy, and returns it. */
    tab.until = async (code, what, ms = 10_000) => {
      const end = Date.now() + ms;
      for (;;) {
        const value = await tab.eval(code).catch(() => null);
        if (value) return value;
        if (Date.now() > end) {
          const seen = await tab
            .eval(
              '(document.querySelector("dialog[open]") ?? document.querySelector("#main")).innerText.replace(/\\s+/g, " ").slice(0, 300)',
            )
            .catch(() => "");
          throw new Error(`Timed out waiting for ${what ?? code}\n--- page says:\n${seen}`);
        }
        await sleep(80);
      }
    };
    tab.goto = async (url) => {
      await call("Page.navigate", { url });
      await sleep(60);
      // The page itself, not the note in its place while it loads (Waiting.tsx).
      await tab.until(
        `location.href !== "about:blank" && document.readyState === "complete" &&
         !!document.querySelector("#main > :not([role=status])")`,
        `${url} to load`,
        20_000,
      );
    };
    tab.text = () => tab.eval("document.body.innerText");
    // Large titles are set on several lines.
    const words = `document.body.innerText.toLowerCase().replace(/\\s+/g, " ")`;
    tab.see = (text, ms) =>
      tab.until(
        `${words}.includes(${JSON.stringify(text.toLowerCase())})`,
        `the text "${text}"`,
        ms,
      );
    tab.gone = (text, ms) =>
      tab.until(
        `!${words}.includes(${JSON.stringify(text.toLowerCase())})`,
        `"${text}" to go away`,
        ms,
      );
    // Finds a control by its accessible name or text; `within` narrows it to part of the page.
    const FIND = `(name, within) => {
      const root = within ? document.querySelector(within) : (document.querySelector("dialog[open]") ?? document);
      if (!root) return null;
      const all = [...root.querySelectorAll('a,button,input,select,textarea,summary,[role^="menuitem"],[role="tab"],[role="option"],[role="switch"],[role="checkbox"]')]
        .filter((el) => el.checkVisibility({ visibilityProperty: true }));
      const nameOf = (el) => (el.getAttribute("aria-label")
        ?? (el.labels?.length ? [...el.labels].map((l) => l.innerText).join(" ") : null)
        ?? (el.innerText || el.placeholder || el.title || el.value || "")).replace(/\\s+/g, " ").trim().toLowerCase();
      const want = name.toLowerCase();
      return all.find((el) => nameOf(el) === want) ?? all.find((el) => nameOf(el).startsWith(want))
        ?? all.find((el) => nameOf(el).includes(want)) ?? null;
    }`;
    const quote = (value) => JSON.stringify(value ?? null);
    tab.has = (name, within) => tab.eval(`!!(${FIND})(${quote(name)}, ${quote(within)})`);
    tab.click = async (name, within) => {
      await tab.until(
        `(() => { const el = (${FIND})(${quote(name)}, ${quote(within)}); return el && !el.disabled })()`,
        `the control "${name}"`,
      );
      const aim = () =>
        tab.eval(`(async () => {
        // A font that arrives late moves the page.
        await document.fonts.ready;
        const el = (${FIND})(${quote(name)}, ${quote(within)});
        if (!el) return null;
        el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
        // Animations move things: wait until it has stood still and no page change is running.
        const changing = () => document.getAnimations().some((a) =>
          a.playState === "running" && a.effect?.getComputedTiming().endTime !== Infinity &&
          (a.effect?.pseudoElement?.startsWith("::view-transition") || a.effect?.target?.contains(el)));
        let box = el.getBoundingClientRect();
        for (let i = 0, still = 0; i < 60 && still < 3; i++) {
          await new Promise((r) => setTimeout(r, 40));
          const now = el.getBoundingClientRect();
          const moved = Math.abs(now.x - box.x) + Math.abs(now.y - box.y) >= 0.5;
          still = moved || changing() ? 0 : still + 1;
          box = now;
        }
        const x = box.x + box.width / 2, y = box.y + box.height / 2;
        const top = document.elementFromPoint(x, y);
        const hit = top && (el.contains(top) || [...(el.labels ?? [])].some((l) => l.contains(top)));
        return { x, y, hit, over: top && (top.className || top.tagName) };
      })()`);
      let at = await aim();
      for (let i = 0; i < 12 && !at?.hit; i++) {
        await sleep(150);
        at = await aim();
      }
      if (!at?.hit)
        throw new Error(`"${name}" can't be clicked: ${at?.over ?? "nothing"} is there`);
      const mouse = { x: at.x, y: at.y, button: "left", clickCount: 1 };
      await call("Input.dispatchMouseEvent", { ...mouse, type: "mouseMoved", button: "none" });
      await call("Input.dispatchMouseEvent", { ...mouse, type: "mousePressed" });
      await call("Input.dispatchMouseEvent", { ...mouse, type: "mouseReleased" });
      await sleep(120);
    };
    /** Types over whatever a field holds. */
    tab.fill = async (name, value, within) => {
      await tab.until(`!!(${FIND})(${quote(name)}, ${quote(within)})`, `the field "${name}"`);
      await tab.eval(`(() => {
        const el = (${FIND})(${quote(name)}, ${quote(within)});
        el.focus();
        if (el.tagName === "SELECT") {
          const option = [...el.options].find((o) => o.value === ${quote(value)} || o.text === ${quote(value)});
          if (!option) throw new Error("No option " + ${quote(value)} + " in " + ${quote(name)});
          Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(el, option.value);
          el.dispatchEvent(new Event("change", { bubbles: true }));
        } else if (["date", "month", "time"].includes(el.type)) {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, ${quote(value)});
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
        } else el.select?.();
      })()`);
      const plain = await tab.eval(
        `!["SELECT"].includes(document.activeElement.tagName) && !["date", "month", "time"].includes(document.activeElement.type)`,
      );
      if (plain) {
        if (value === "") await tab.press("Backspace");
        else await call("Input.insertText", { text: value });
      }
      await sleep(40);
    };
    /** Types into whatever has the focus. */
    tab.type = (text) => call("Input.insertText", { text });
    tab.press = async (key, modifiers = 0) => {
      const codes = {
        Enter: 13,
        Escape: 27,
        Tab: 9,
        Backspace: 8,
        " ": 32,
        ArrowUp: 38,
        ArrowDown: 40,
        ArrowLeft: 37,
        ArrowRight: 39,
      };
      const windowsVirtualKeyCode = codes[key] ?? key.toUpperCase().charCodeAt(0);
      const text = key === "Enter" ? "\r" : key.length === 1 ? key : undefined;
      const code = { "/": "Slash", " ": "Space" }[key] ?? key;
      const event = { key, code, windowsVirtualKeyCode, modifiers };
      await call("Input.dispatchKeyEvent", {
        ...event,
        type: "keyDown",
        ...(text ? { text } : {}),
      });
      await call("Input.dispatchKeyEvent", { ...event, type: "keyUp" });
      await sleep(80);
    };
    tab.shot = async (file, { full = false } = {}) => {
      const { data } = await call("Page.captureScreenshot", {
        format: "jpeg",
        quality: 80,
        captureBeyondViewport: full,
      });
      writeFileSync(file, Buffer.from(data, "base64"));
    };
    /** Calls the API from the page, with its cookies and CSRF token. */
    tab.api = (method, path, json) =>
      tab.eval(
        async (method, path, json) => {
          const token = () => /XSRF-TOKEN=([^;]+)/.exec(document.cookie)?.[1];
          if (!token()) await fetch("/api/auth/me");
          const res = await fetch(`/api${path}`, {
            method,
            headers: {
              Accept: "application/json",
              ...(method === "GET" ? {} : { "X-XSRF-TOKEN": decodeURIComponent(token() ?? "") }),
              ...(json == null ? {} : { "Content-Type": "application/json" }),
            },
            ...(json == null ? {} : { body: JSON.stringify(json) }),
          });
          const text = await res.text();
          let data = text;
          try {
            data = JSON.parse(text);
          } catch {
            // Not JSON: keep the text.
          }
          return { status: res.status, data };
        },
        method,
        path,
        json ?? null,
      );
    tab.close = () => send("Target.closeTarget", { targetId });
    return tab;
  }

  return {
    page,
    async close() {
      const gone = new Promise((resolve) =>
        child.exitCode === null ? child.once("exit", resolve) : resolve(),
      );
      // The browser can be gone before it answers.
      void send("Browser.close").catch(() => {});
      await gone;
      await sleep(300);
      try {
        rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch {
        // Windows can hold a file a moment longer; it is only a temporary profile.
      }
    },
  };
}
