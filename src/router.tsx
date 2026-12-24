import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { Waiting } from "./components/Waiting";
import { transitionTypes } from "./motion/carry-art";
import { motionOn } from "./motion/prefs";
import { routeTree } from "./routeTree.gen";

export function createAppRouter(queryClient = new QueryClient()) {
  return createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Start loading a page's code and data when a link is hovered or touched, so the click
    // that follows usually renders at once.
    defaultPreload: "intent",
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
    // Shown when a page takes longer than a second, and not a moment longer than it takes.
    defaultPendingComponent: Waiting,
    defaultPendingMinMs: 0,
    // Page changes wipe from one page to the next, and card art grows into the game page.
    defaultViewTransition: motionOn ? { types: transitionTypes } : false,
  });
}

export const router = createAppRouter();

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
