import type { Palette } from "@/data/palettes";

interface Look {
  name: string;
  tone: "light" | "dark";
  /** The browser's own bar on phones: the page's colour, --floor. */
  bar: string;
  /** The metal the logo is made of. Without one it is silver with a little rainbow in it. */
  metal?: string;
  /** The moving background. Without one it follows the game on screen. */
  palette?: Palette;
  /** Under a game's art, where a light look is dark as well. */
  stage?: Palette;
  /** Nothing behind the page but its own colour, except under a game's art. */
  plain?: true;
}

const GREYS: Palette = ["#000000", "#1f1f1f", "#141414"];

/** What the visitor can pick. The rest of their colours are in src/styles/looks.css. */
export const LOOKS = {
  dark: { name: "Dark", tone: "dark", bar: "#0b0820" },
  light: { name: "Light", tone: "light", bar: "#faf9fe" },
  black: {
    name: "Pure dark",
    tone: "dark",
    bar: "#000000",
    metal: "#ffffff",
    stage: GREYS,
    plain: true,
  },
  white: {
    name: "Pure white",
    tone: "light",
    bar: "#ffffff",
    metal: "#ffffff",
    stage: GREYS,
    plain: true,
  },
  neon: {
    name: "Neon",
    tone: "dark",
    bar: "#0d0318",
    metal: "#ff9be6",
    palette: ["#14052e", "#e0148f", "#0a7cc6"],
  },
  gold: {
    name: "Gold",
    tone: "dark",
    bar: "#110b02",
    metal: "#ffd27a",
    palette: ["#1f1503", "#9f6e13", "#7d4f12"],
  },
  ember: {
    name: "Ember",
    tone: "dark",
    bar: "#190605",
    metal: "#ffb59e",
    palette: ["#2b0806", "#cc3a10", "#a85a12"],
  },
  sunset: {
    name: "Sunset",
    tone: "dark",
    bar: "#160515",
    metal: "#ffb8c4",
    palette: ["#2a0f3d", "#d43a72", "#b8602a"],
  },
  ocean: {
    name: "Ocean",
    tone: "dark",
    bar: "#000e1d",
    metal: "#bfe6ff",
    palette: ["#04213a", "#0f63a8", "#0f8088"],
  },
  toxic: {
    name: "Toxic",
    tone: "dark",
    bar: "#050f05",
    metal: "#ccf5a8",
    palette: ["#06210f", "#3b8a1c", "#0f7a5c"],
  },
  sakura: {
    name: "Sakura",
    tone: "light",
    bar: "#fff1f9",
    metal: "#ffc2da",
    palette: ["#ff8fbd", "#ff2f7d", "#a24dff"],
    stage: ["#3a0d2a", "#b82a68", "#7040a8"],
  },
  mint: {
    name: "Mint",
    tone: "light",
    bar: "#eafef6",
    metal: "#b5f0d8",
    palette: ["#4fdcaa", "#00c483", "#1a9be0"],
    stage: ["#062b24", "#127a5c", "#1f6f96"],
  },
} satisfies Record<string, Look>;

export type Theme = keyof typeof LOOKS;
export const lookOf = (theme: Theme): Look => LOOKS[theme];
const known = (name: string | null | undefined): name is Theme =>
  !!name && Object.hasOwn(LOOKS, name);

const KEY = "gamelarp.theme"; // public/theme.js reads it too

/** The look on screen; public/theme.js picks the first one before the page is drawn. */
export function currentTheme(): Theme {
  const { look } = document.documentElement.dataset;
  return known(look) ? look : "dark";
}

/** Colours the page, and the browser's own bar on phones. */
export function showTheme(theme: Theme) {
  const { tone, bar } = lookOf(theme);
  document.documentElement.dataset["look"] = theme;
  document.documentElement.dataset["theme"] = tone;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bar);
  watchers.forEach((tell) => tell());
}

const watchers = new Set<() => void>();
/** For useSyncExternalStore: the look can change from the header, the account page or the system. */
export function watchTheme(tell: () => void) {
  watchers.add(tell);
  return () => void watchers.delete(tell);
}

/** What the visitor picked in this browser, or null when it follows the system. */
export function themeChoice(): Theme | null {
  try {
    const saved = localStorage.getItem(KEY);
    return known(saved) ? saved : null;
  } catch {
    return null; // Storage is blocked: follow the system.
  }
}

const systemLight = window.matchMedia("(prefers-color-scheme: light)");
const systemTheme = (): Theme => (systemLight.matches ? "light" : "dark");

/** Null goes back to following the system. */
export function saveTheme(choice: Theme | null) {
  try {
    if (choice) localStorage.setItem(KEY, choice);
    else localStorage.removeItem(KEY);
  } catch {
    // Storage is blocked: the choice lasts until the page is reloaded.
  }
  showTheme(choice ?? systemTheme()); // last, because whoever it tells reads the choice again
}

systemLight.addEventListener("change", () => {
  if (!themeChoice()) showTheme(systemTheme());
});
