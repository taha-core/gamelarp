import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useSession } from "@/hooks/use-account";
import { sessionQueryOptions } from "@/lib/auth";

it("stays ready while it asks an unreachable server again", async () => {
  const fetch = vi.fn(() => Promise.reject(new TypeError("offline")));
  vi.stubGlobal("fetch", fetch);
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  const { result } = renderHook(useSession, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  expect(result.current.ready).toBe(false);
  await waitFor(() => expect(result.current.ready).toBe(true));

  // The next try never ends: the answer from before still counts.
  fetch.mockImplementation(() => new Promise(() => {}));
  act(() => void client.fetchQuery(sessionQueryOptions).catch(() => {}));
  await waitFor(() => expect(client.isFetching()).toBe(1));
  expect(result.current).toEqual({ user: null, ready: true });
  vi.unstubAllGlobals();
});
