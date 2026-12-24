import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useSession } from "@/hooks/use-account";
import { rememberLogin, sessionQueryOptions } from "@/lib/auth";

beforeEach(() => {
  const saved = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
  });
});
afterEach(() => vi.unstubAllGlobals());

function session(client: QueryClient) {
  return renderHook(useSession, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  }).result;
}

it("keeps only those waiting for a sleeping server who were logged in before", () => {
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  expect(session(new QueryClient()).current).toEqual({ user: null, ready: true });
  rememberLogin(true);
  expect(session(new QueryClient()).current).toEqual({ user: null, ready: false });
});

it("stays ready while it asks an unreachable server again", async () => {
  const fetch = vi.fn(() => Promise.reject(new TypeError("offline")));
  vi.stubGlobal("fetch", fetch);
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  rememberLogin(true);
  const result = session(client);
  expect(result.current.ready).toBe(false);
  await waitFor(() => expect(result.current.ready).toBe(true));

  // The next try never ends: the answer from before still counts.
  fetch.mockImplementation(() => new Promise(() => {}));
  act(() => void client.fetchQuery(sessionQueryOptions).catch(() => {}));
  await waitFor(() => expect(client.isFetching()).toBe(1));
  expect(result.current).toEqual({ user: null, ready: true });
});
