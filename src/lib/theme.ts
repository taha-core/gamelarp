// Light or dark. The system decides until the visitor uses the button in the header or menu.
export type Theme = "light" | "dark";

const KEY = "gamelarp.theme"; // public/theme.js reads it too

/** The theme on screen; public/theme.js picks the first one before the page is drawn. */
export function currentTheme(): Theme {
  return document.documentElement.dataset["theme"] === "light" ? "light" : "dark";
}

/** Colours the page, and the browser's own bar on phones. */
export function showTheme(theme: Theme) {
  document.documentElement.dataset["theme"] = theme;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", theme === "light" ? "#fafafe" : "#110d2b");
  watchers.forEach((tell) => tell());
}

const watchers = new Set<() => void>();
/** For useSyncExternalStore: the theme can change from the header, the account page or the system. */
export function watchTheme(tell: () => void) {
  watchers.add(tell);
  return () => void watchers.delete(tell);
}

/** What the visitor picked in this browser, or null when it follows the system. */
export function themeChoice(): Theme | null {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === "light" || saved === "dark" ? saved : null;
  } catch {
    return null; // Storage is blocked: follow the system.
  }
}

const systemLight = window.matchMedia("(prefers-color-scheme: light)");
const systemTheme = (): Theme => (systemLight.matches ? "light" : "dark");

/** Null goes back to following the system. */
export function saveTheme(choice: Theme | null) {
  showTheme(choice ?? systemTheme());
  try {
    if (choice) localStorage.setItem(KEY, choice);
    else localStorage.removeItem(KEY);
  } catch {
    // Storage is blocked: the choice lasts until the page is reloaded.
  }
}

systemLight.addEventListener("change", () => {
  if (!themeChoice()) showTheme(systemTheme());
});
