import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { ApiError } from "@/lib/api";
import { ANONYMOUS, logout, sessionQueryOptions, type User } from "@/lib/auth";
import {
  addToLibrary,
  libraryQueryOptions,
  removeFromLibrary,
  updateLibraryEntry,
  type LibraryEntry,
  type LibraryStatus,
} from "@/lib/library";
import { notify } from "@/lib/notify";

/**
 * The logged-in player, or null. `ready` is false until the first answer from the server; if the
 * server can't be reached the visitor is treated as logged out.
 */
export function useSession(): { user: User | null; ready: boolean } {
  const { data, isPending } = useQuery(sessionQueryOptions);
  return { user: data?.user ?? null, ready: !isPending };
}

/** The player's library; empty (and not fetched) when nobody is logged in. */
export function useLibrary() {
  const { user } = useSession();
  return useQuery({ ...libraryQueryOptions, enabled: user !== null });
}

/** This game's library entry for the logged-in player, if they have added it. */
export function useLibraryEntry(gameSlug: string): LibraryEntry | undefined {
  const { user } = useSession();
  const { data } = useQuery({
    ...libraryQueryOptions,
    enabled: user !== null,
    select: (entries) => entries.find((entry) => entry.gameSlug === gameSlug),
  });
  return user ? data : undefined;
}

/** Keeps the cached session and library in step with what the server just did. */
export function useAccountCache() {
  const queryClient = useQueryClient();
  return useMemo(
    () => ({
      loggedIn(user: User) {
        queryClient.setQueryData(sessionQueryOptions.queryKey, { authenticated: true, user });
        queryClient.removeQueries({ queryKey: libraryQueryOptions.queryKey });
      },
      loggedOut() {
        queryClient.setQueryData(sessionQueryOptions.queryKey, ANONYMOUS);
        queryClient.removeQueries({ queryKey: libraryQueryOptions.queryKey });
      },
      setEntries(update: (entries: LibraryEntry[]) => LibraryEntry[]) {
        queryClient.setQueryData(libraryQueryOptions.queryKey, (entries) => update(entries ?? []));
      },
    }),
    [queryClient],
  );
}

export function useLogout() {
  const cache = useAccountCache();
  const navigate = useNavigate();
  return useCallback(async () => {
    try {
      await logout();
    } catch (err) {
      notify.error(err instanceof Error ? err.message : "Could not log out.");
      return;
    }
    cache.loggedOut();
    notify.success("Logged out. See you next run!");
    if (window.location.pathname === "/my-library") void navigate({ to: "/" });
  }, [cache, navigate]);
}

/**
 * Adds, changes and removes library entries, updating the cached library with the server's
 * answer. A 401 means the login ran out (for example the server restarted): the player is sent
 * to the login page and comes back here afterwards.
 */
export function useLibraryActions() {
  const cache = useAccountCache();
  const navigate = useNavigate();

  const fail = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 401) {
        cache.loggedOut();
        notify.error("Your login ran out. Please log in again.");
        void navigate({ to: "/login", search: { next: window.location.pathname } });
      } else {
        notify.error(err instanceof Error ? err.message : "Something went wrong.");
      }
    },
    [cache, navigate],
  );

  return {
    async add(input: {
      gameSlug: string;
      status: LibraryStatus;
      hoursPlayed?: number;
      notes?: string | null;
    }): Promise<LibraryEntry | null> {
      try {
        const entry = await addToLibrary(input);
        cache.setEntries((entries) => [
          entry,
          ...entries.filter((e) => e.gameSlug !== entry.gameSlug),
        ]);
        return entry;
      } catch (err) {
        fail(err);
        return null;
      }
    },
    async update(
      gameSlug: string,
      changes: { status?: LibraryStatus; hoursPlayed?: number; notes?: string },
    ): Promise<LibraryEntry | null> {
      try {
        const entry = await updateLibraryEntry(gameSlug, changes);
        cache.setEntries((entries) => entries.map((e) => (e.gameSlug === gameSlug ? entry : e)));
        return entry;
      } catch (err) {
        fail(err);
        return null;
      }
    },
    async remove(gameSlug: string): Promise<boolean> {
      try {
        await removeFromLibrary(gameSlug);
        cache.setEntries((entries) => entries.filter((e) => e.gameSlug !== gameSlug));
        return true;
      } catch (err) {
        fail(err);
        return false;
      }
    },
  };
}
