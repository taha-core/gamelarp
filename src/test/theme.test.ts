import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { currentTheme, saveTheme } from "@/lib/theme";

const startup = readFileSync(path.resolve(__dirname, "../../public/theme.js"), "utf8");
/** Loads the page again, on a system set to light or dark. */
function reload(system: "light" | "dark") {
  delete document.documentElement.dataset["theme"];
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
});
