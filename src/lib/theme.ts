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
    ?.setAttribute("content", theme === "light" ? "#f1f0ff" : "#110d2b");
}

export function saveTheme(theme: Theme) {
  showTheme(theme);
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Storage is blocked: the choice lasts until the page is reloaded.
  }
}
