import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { currentTheme, showTheme } from "./lib/theme";
import { returnArt } from "./motion/carry-art";
import { startPointerEffects } from "./motion/pointer";
import { finePointer, motionOn } from "./motion/prefs";
import { router } from "./router";
import "./styles.css";

showTheme(currentTheme());
document.documentElement.dataset["motion"] = motionOn ? "on" : "off";
if (motionOn) {
  returnArt(router);
  if (finePointer) startPointerEffects();
}

// The one in index.html is for those who don't run the site. From here on each page writes its own.
document.querySelector('meta[name="description"]')?.remove();

// A part of the site that loads later couldn't be fetched. In a tab from before the last deployment
// it is gone for good, so on to the new version. Without a connection a reload would lose the page.
window.addEventListener("vite:preloadError", () => {
  void fetch(import.meta.env.BASE_URL)
    .then(async (start) => {
      const mine = new URL(import.meta.url).pathname;
      if (start.ok && !(await start.text()).includes(mine)) window.location.reload();
    })
    .catch(() => {});
});

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error('index.html is missing <div id="root">');

createRoot(rootElement).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
