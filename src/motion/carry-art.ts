import type { AnyRouter } from "@tanstack/react-router";
import { POSTERS } from "@/data/posters";
import { motionOn } from "./prefs";
import { skipReveals } from "./reveal";

/*
 * The clicked card's artwork grows into the game page's banner, and shrinks back into the card on
 * the way out. Both ends get the same view-transition-name for the length of one navigation and
 * the browser moves one into the other; browsers without view transitions just change page.
 */
const NAME = "game-art";
let carrying: string | null = null;
let named: HTMLElement[] = [];

/** Keeps the banner's subject in the picture while it is squeezed into a card, or out of one. */
function aim(slug: string) {
  const at = POSTERS[slug]?.subject.onScreen ?? 0.5;
  document.documentElement.style.setProperty("--art-at", `${at * 100}%`);
}

function name(el: HTMLElement | null | undefined, as: string) {
  if (!el) return;
  el.style.viewTransitionName = as;
  // The hover details stay behind (games.css).
  el.dataset["carried"] = "";
  named.push(el);
}

function clearNames() {
  for (const el of named) {
    el.style.viewTransitionName = "";
    delete el.dataset["carried"];
  }
  named = [];
}

/** Call when a link to a game is clicked; finds the artwork in or around the link. */
export function carryArt(link: Element, slug: string) {
  if (!motionOn) return;
  clearNames();
  const holder = link.closest("[data-art-holder]") ?? link;
  name(holder.querySelector<HTMLElement>("[data-art]"), NAME);
  aim(slug);
  carrying = slug;
}

/** The game page's banner calls this as it appears, to receive the artwork. */
export function receiveArt(slug: string, banner: HTMLElement, copy: HTMLElement): boolean {
  const received = carrying === slug;
  carrying = null;
  if (!received) return false;
  clearNames();
  name(banner, NAME);
  name(copy, "game-copy");
  window.setTimeout(clearNames, 1200);
  return true;
}

function gameSlug(pathname: string): string | null {
  return /^\/games\/([^/]+)/.exec(pathname)?.[1] ?? null;
}

/** The view transition types for a navigation, or false for none (for example a filter change). */
export function transitionTypes(info: {
  fromLocation?: { pathname: string };
  toLocation: { pathname: string };
  pathChanged: boolean;
}): string[] | false {
  if (!info.pathChanged || !info.fromLocation) return false;
  return [carrying ? "art" : "page"];
}

/** Sends the banner back into its card when the player leaves a game page for a list. */
export function returnArt(router: AnyRouter) {
  let leaving: string | null = null;
  router.subscribe("onBeforeLoad", ({ fromLocation, toLocation }) => {
    const from = fromLocation && gameSlug(fromLocation.pathname);
    leaving = from && !gameSlug(toLocation.pathname) ? from : null;
    if (!leaving) return;
    clearNames();
    name(document.querySelector<HTMLElement>("[data-banner]"), NAME);
    aim(leaving);
    carrying = leaving;
  });
  router.subscribe("onRendered", () => {
    if (!leaving) return;
    const slug = leaving;
    leaving = null;
    carrying = null;
    clearNames();
    const card = [...document.querySelectorAll<HTMLElement>(`[data-art="${slug}"]`)].find((el) => {
      const box = el.getBoundingClientRect();
      return box.width > 0 && box.bottom > 0 && box.top < window.innerHeight;
    });
    skipReveals();
    name(card, NAME);
    window.setTimeout(clearNames, 1200);
  });
}
