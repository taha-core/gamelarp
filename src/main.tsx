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

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error('index.html is missing <div id="root">');

createRoot(rootElement).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
