import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { useFeature } from "@/hooks/use-features";
import { ApiError } from "@/lib/api";
import { ANONYMOUS, logout, sessionQueryOptions, wasLoggedIn, type User } from "@/lib/auth";
import {
  addToLibrary,
  changesFor,
  libraryQueryOptions,
  removeFromLibrary,
  restoreToLibrary,
  updateLibraryEntry,
  updateRun,
  type LibraryChanges,
  type LibraryChoice,
  type LibraryEntry,
  type LibraryStatus,
} from "@/lib/library";
import { notify } from "@/lib/notify";
import {
  EMPTY_SHELF,
  NO_MARK,
  bulkChange,
  shelfQueryOptions,
  type BulkAction,
  type BulkResult,
  type Mark,
  type Shelf,
} from "@/lib/shelf";

/**
 * The logged-in player, or null. `ready` is false until the first answer from the server, but only
 * where that is likely to name somebody. If the server can't be reached the visitor is treated as
 * logged out.
 */
export function useSession(): { user: User | null; ready: boolean } {
  // Not isPending: after a failure that is true again with every new try, and what waits for `ready`
  // would vanish under the pointer (hovering a link to the login page is such a try).
  const { data, isFetched } = useQuery(sessionQueryOptions);
  return { user: data?.user ?? null, ready: isFetched || !wasLoggedIn() };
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

/** Favourites, wishlist, ownership, tags and collections; empty until loaded or logged in. */
export function useShelf(): Shelf {
  const { user } = useSession();
  const on = useFeature("library");
  const { data } = useQuery({ ...shelfQueryOptions, enabled: user !== null && on });
  return (user && data) || EMPTY_SHELF;
}

export function useMark(gameSlug: string): Omit<Mark, "gameSlug"> {
  const { user } = useSession();
  const on = useFeature("library");
  const { data } = useQuery({
    ...shelfQueryOptions,
    enabled: user !== null && on,
    select: (shelf) => shelf.marks.find((mark) => mark.gameSlug === gameSlug),
  });
  return (user && data) || NO_MARK;
}

/** Cached answers that are the same for everybody. All others belong to whoever is logged in. */
const PUBLIC_QUERIES = new Set<unknown>(["session", "features", "catalog"]);

/** Keeps the cached session and library in step with what the server just did. */
export function useAccountCache() {
  const queryClient = useQueryClient();
  return useMemo(() => {
    // Nothing one player loaded may show up for the next one in the same browser. What is on
    // screen right now is loaded again; the rest is dropped.
    const forget = () => {
      const predicate = (query: { queryKey: readonly unknown[] }) =>
        !PUBLIC_QUERIES.has(query.queryKey[0]);
      queryClient.removeQueries({ type: "inactive", predicate });
      // A moment later, so that what needs a login has noticed there is none and doesn't ask.
      setTimeout(() => void queryClient.resetQueries({ type: "active", predicate }));
    };
    return {
      loggedIn(user: User) {
        queryClient.setQueryData(sessionQueryOptions.queryKey, { authenticated: true, user });
        forget();
      },
      loggedOut() {
        queryClient.setQueryData(sessionQueryOptions.queryKey, ANONYMOUS);
        queryClient.removeQueries({ queryKey: libraryQueryOptions.queryKey });
        forget();
      },
      forget,
      setEntries(update: (entries: LibraryEntry[]) => LibraryEntry[]) {
        queryClient.setQueryData(libraryQueryOptions.queryKey, (entries) => update(entries ?? []));
      },
      setShelf(shelf: Shelf) {
        queryClient.setQueryData(shelfQueryOptions.queryKey, shelf);
      },
      /** Everything worked out from the library: sessions, overview, recap, points. */
      libraryMoved(withShelf = false) {
        for (const key of [["library", "sessions"], ["overview"], ["points"]]) {
          void queryClient.invalidateQueries({ queryKey: key });
        }
        if (withShelf) void queryClient.invalidateQueries({ queryKey: shelfQueryOptions.queryKey });
      },
    };
  }, [queryClient]);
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
    notify.success("Logged out");
    if (/^\/(my-library|account|admin)/.test(window.location.pathname)) void navigate({ to: "/" });
  }, [cache, navigate]);
}

/**
 * What to do when a change fails. A 401 means the login ran out (for example the server
 * restarted): the player is sent to the login page and comes back here afterwards.
 */
export function useFailure() {
  const cache = useAccountCache();
  const navigate = useNavigate();
  return useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 401) {
        cache.loggedOut();
        notify.error("Your login ran out. Log in again to carry on");
        void navigate({ to: "/login", search: { next: window.location.pathname } });
      } else {
        notify.error(err instanceof Error ? err.message : "Something went wrong.");
      }
    },
    [cache, navigate],
  );
}

/**
 * Adds, changes and removes library entries, updating the cached library with the server's
 * answer. Each resolves to null (or false) after a failure, which the player has then seen.
 */
export function useLibraryActions() {
  const cache = useAccountCache();
  const fail = useFailure();

  return useMemo(() => {
    /** Runs a change that answers with the entry, and puts that entry in the cache. */
    async function save(change: Promise<LibraryEntry>, withShelf = false) {
      try {
        const entry = await change;
        cache.setEntries((entries) =>
          entries.some((e) => e.gameSlug === entry.gameSlug)
            ? entries.map((e) => (e.gameSlug === entry.gameSlug ? entry : e))
            : [entry, ...entries].sort((a, b) => b.addedAt.localeCompare(a.addedAt)),
        );
        cache.libraryMoved(withShelf);
        return entry;
      } catch (err) {
        fail(err);
        return null;
      }
    }

    return {
      save,
      add(input: {
        gameSlug: string;
        status: LibraryStatus;
        hoursPlayed?: number;
        notes?: string | null;
      }): Promise<LibraryEntry | null> {
        return save(addToLibrary(input));
      },
      update(gameSlug: string, changes: LibraryChanges): Promise<LibraryEntry | null> {
        return save(updateLibraryEntry(gameSlug, changes));
      },
      /** Picks a status, adding the game first if it isn't in the library yet. */
      async choose(
        gameSlug: string,
        choice: LibraryChoice,
        known: boolean,
      ): Promise<LibraryEntry | null> {
        if (known) return save(updateLibraryEntry(gameSlug, changesFor(choice)));
        const status = changesFor(choice).status ?? "CURRENTLY_PLAYING";
        const added = await save(addToLibrary({ gameSlug, status }));
        const run = added?.runs?.[0];
        // Finished before it was added: the date stays unknown, only "100%" is noted.
        return choice === "FULL" && run
          ? save(updateRun(gameSlug, run.id, { kind: "FULL", completedOn: null }))
          : added;
      },
      async remove(gameSlug: string): Promise<boolean> {
        try {
          await removeFromLibrary(gameSlug);
          cache.setEntries((entries) => entries.filter((e) => e.gameSlug !== gameSlug));
          cache.libraryMoved(true);
          return true;
        } catch (err) {
          fail(err);
          return false;
        }
      },
      restore(gameSlug: string): Promise<LibraryEntry | null> {
        return save(restoreToLibrary(gameSlug), true);
      },
    };
  }, [cache, fail]);
}

/** Runs a change to the shelf (src/lib/shelf.ts) and caches the shelf it answers with. */
export function useShelfChange() {
  const cache = useAccountCache();
  const fail = useFailure();
  return useCallback(
    async (change: Promise<Shelf>): Promise<Shelf | null> => {
      try {
        const shelf = await change;
        cache.setShelf(shelf);
        return shelf;
      } catch (err) {
        fail(err);
        return null;
      }
    },
    [cache, fail],
  );
}

/** One change to many games. The answer lists the games it worked for and the ones it didn't. */
export function useBulk() {
  const queryClient = useQueryClient();
  const cache = useAccountCache();
  const fail = useFailure();
  return useMemo(
    () => ({
      async bulk(games: string[], action: BulkAction, value?: string): Promise<BulkResult | null> {
        try {
          const result = await bulkChange(games, action, value);
          cache.libraryMoved();
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: libraryQueryOptions.queryKey, exact: true }),
            queryClient.invalidateQueries({ queryKey: shelfQueryOptions.queryKey }),
          ]);
          return result;
        } catch (err) {
          fail(err);
          return null;
        }
      },
    }),
    [queryClient, cache, fail],
  );
}
