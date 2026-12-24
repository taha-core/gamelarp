import { QueryClient } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import {
  cleanup,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GAMES } from "@/data/catalog";
import { routeTree } from "@/routeTree.gen";

// A phone that wants less motion (jsdom has no layout to animate). The site reads it at the start.
vi.hoisted(() => {
  const media = window.matchMedia;
  const phone = ["(max-width: 767px)", "(prefers-reduced-motion: reduce)"];
  window.matchMedia = (query) => ({ ...media(query), matches: phone.includes(query) });
});

// Whole pages, each loaded on demand: a busy computer needs more than the usual second.
configure({ asyncUtilTimeout: 10_000 });
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  vi.stubGlobal("fetch", () => Promise.reject(new TypeError("offline")));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function open(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(["features"], { discovery: true });
  const history = createMemoryHistory({ initialEntries: [path] });
  const router = createRouter({ routeTree, context: { queryClient }, history });
  render(<RouterProvider router={router} />);
  return { history, search: () => router.state.location.search as Record<string, unknown> };
}

it("keeps the sheet, the button, the chips and the address together", async () => {
  const { history, search } = open("/library?genre=all&pain=all&sort=featured");
  fireEvent.click(await screen.findByRole("button", { name: "Filters" }));
  const sheet = within(screen.getByRole("dialog", { name: "Filters" }));
  expect(history.length).toBe(1);

  fireEvent.click(sheet.getByRole("button", { name: "Hardcore" }));
  await waitFor(() => expect(search()).toMatchObject({ pain: "hard" }));
  fireEvent.click(sheet.getByRole("button", { name: "Most pain" }));
  await waitFor(() => expect(search()).toMatchObject({ pain: "hard", sort: "pain" }));
  expect(history.length).toBe(1);
  const hard = GAMES.filter((game) => game.painBucket === "hard").length;
  fireEvent.click(sheet.getByRole("button", { name: `Show ${hard} games` }));

  expect(screen.queryByRole("dialog", { name: "Filters" })).toBeNull();
  expect(screen.getByRole("button", { name: "Filters, 1 on" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Remove the filter Hardcore" }));
  await waitFor(() => expect(search()).toMatchObject({ pain: "all", sort: "pain" }));
});

it("opens a shared address with everything in it switched on", async () => {
  open("/library?genre=rpg&pain=all&sort=time&q=souls&level=5&time=month");
  fireEvent.click(await screen.findByRole("button", { name: "Filters, 3 on" }));
  const sheet = within(screen.getByRole("dialog", { name: "Filters" }));
  const on = sheet.getAllByRole("button", { pressed: true }).map((b) => b.textContent);
  expect(on).toEqual(["RPG", "Level 5", "Shortest first"]);
  expect(sheet.getByLabelText("Time to finish")).toHaveDisplayValue("25–59h");
  expect(sheet.getByRole("button", { name: "Best match" })).toBeVisible();
});

it("stays a table with a name for every row, and no two buttons with the same name", async () => {
  open("/compare?games=elden-ring,sekiro");
  const table = within(await screen.findByRole("table"));
  const names = table.getAllByRole("columnheader").map((h) => h.textContent);
  expect(names).toEqual(["Elden Ring", "Sekiro: Shadows Die Twice"]);
  const row = table.getByRole("rowheader", { name: /^Main story/ }).closest("tr")!;
  expect(
    within(row)
      .getAllByRole("cell")
      .map((c) => c.textContent),
  ).toEqual(["~60h", "~30h"]);
  const actions = [...table.getAllByRole("button"), ...table.getAllByRole("link")].map(
    (el) => el.getAttribute("aria-label") ?? el.textContent,
  );
  expect(new Set(actions).size).toBe(actions.length);
  // Two games fill the screen, so there is nothing to page through.
  expect(screen.queryByRole("group", { name: "Games on screen" })).toBeNull();
});

it("says which of three or four games are on screen", async () => {
  open("/compare?games=elden-ring,sekiro,hades,celeste");
  const pages = within(await screen.findByRole("group", { name: "Games on screen", hidden: true }));
  expect(pages.getByText("1 and 2 of 4 games")).toBeInTheDocument();
  expect(pages.getByLabelText("Previous game")).toHaveAttribute("aria-disabled", "true");
  expect(pages.getByLabelText("Next game")).toHaveAttribute("aria-disabled", "false");
});

it("calls something gone only when the server does", async () => {
  open("/shared/abc");
  await screen.findByRole("heading", { name: /didn't\s*load/ });

  const gone = () => Promise.resolve(new Response("{}", { status: 404 }));
  vi.stubGlobal("fetch", gone);
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await screen.findByRole("heading", { name: /is\s*closed/ });
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
});
