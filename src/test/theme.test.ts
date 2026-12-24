import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOOKS, currentTheme, saveTheme, themeChoice, watchTheme, type Theme } from "@/lib/theme";

const file = (name: string) => readFileSync(path.resolve(__dirname, "../..", name), "utf8");
const styles = file("src/styles/looks.css");
const server = file("backend/src/main/java/com/gamelarp/account/SettingsController.java");
const startup = file("public/theme.js");
/** Loads the page again, on a system set to light or dark. */
function reload(system: "light" | "dark") {
  delete document.documentElement.dataset["theme"];
  delete document.documentElement.dataset["look"];
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes(system) }));
  new Function(startup)();
}

describe("light and dark mode", () => {
  beforeEach(() => {
    const saved = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("follows the system until the visitor picks one", () => {
    reload("light");
    expect(currentTheme()).toBe("light");
    reload("dark");
    expect(currentTheme()).toBe("dark");
  });

  it("keeps the visitor's choice over the system's after a reload", () => {
    saveTheme("light");
    expect(currentTheme()).toBe("light");
    reload("dark");
    expect(currentTheme()).toBe("light");
  });

  it.each(Object.keys(LOOKS) as Theme[])("%s comes back before the page is drawn", (look) => {
    saveTheme(look);
    const { tone } = LOOKS[look];
    reload(tone === "light" ? "dark" : "light");
    expect(document.documentElement.dataset).toMatchObject({ look, theme: tone });
    // The browser would drop a look without its colours, and the server one it doesn't know.
    if (look !== "light" && look !== "dark") expect(styles).toContain(`[data-look="${look}"]`);
    expect(server).toContain(`"${look}"`);
  });

  it("tells the picker once the choice is saved", () => {
    const told: (Theme | null)[] = [];
    const stop = watchTheme(() => told.push(themeChoice()));
    saveTheme("gold");
    stop();
    expect(told).toEqual(["gold"]);
  });

  it("follows the system when the saved name is no longer a look", () => {
    localStorage.setItem("gamelarp.theme", "constructor");
    reload("light");
    expect(currentTheme()).toBe("light");
  });
});
