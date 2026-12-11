import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MOTION_QUERY } from "./motion/query";
import { router } from "./router";
import "./styles.css";

// GSAP animations are for desktops only (see src/motion/query.ts), so they load as a separate
// file, and only when they're wanted. On a desktop the page waits hidden for them, for at most
// 1.5 s (styles.css), so the intro doesn't flash the finished page first.
const motionQuery = window.matchMedia(MOTION_QUERY);
let motionLoaded = false;
function loadMotion(intro: boolean) {
  if (motionLoaded) return;
  motionLoaded = true;
  import("./motion/director")
    .then(({ startMotion }) => startMotion({ intro }))
    .catch(() => document.documentElement.classList.remove("gl-anim-wait"));
}
if (motionQuery.matches) {
  document.documentElement.classList.add("gl-anim-wait");
  loadMotion(true);
} else {
  motionQuery.addEventListener("change", (e) => e.matches && loadMotion(false));
}

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error('index.html is missing <div id="root">');

createRoot(rootElement).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
