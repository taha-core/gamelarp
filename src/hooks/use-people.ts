import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useState } from "react";
import { useFailure, useSession } from "@/hooks/use-account";
import { useFeature } from "@/hooks/use-features";
import { communityApi, peopleQueryOptions, type PeopleAction } from "@/lib/community";
import { notify } from "@/lib/notify";

export function usePeople() {
  const { user } = useSession();
  const on = useFeature("community");
  return useQuery({ ...peopleQueryOptions, enabled: user !== null && on });
}

const DONE: Record<PeopleAction, (name: string) => string> = {
  follow: (name) => `You follow ${name}`,
  unfollow: (name) => `You don't follow ${name} anymore`,
  request: (name) => `Asked ${name}`,
  accept: (name) => `You and ${name} are friends`,
  decline: () => "Declined. They aren't told",
  cancel: () => "Request taken back",
  unfriend: (name) => `You and ${name} aren't friends anymore`,
  block: (name) => `Blocked ${name}. You won't see each other`,
  unblock: (name) => `${name} isn't blocked anymore`,
  mute: (name) => `Muted ${name}. They aren't told`,
  unmute: (name) => `${name} isn't muted anymore`,
};

/** Changes how the player stands with somebody, and reloads everything that depends on it. */
export function usePeopleAction() {
  const queryClient = useQueryClient();
  const fail = useFailure();
  const [busy, setBusy] = useState(false);
  const act = useCallback(
    async (username: string, action: PeopleAction, note?: string): Promise<boolean> => {
      setBusy(true);
      try {
        const people = await communityApi.act(username, action, note);
        queryClient.setQueryData(peopleQueryOptions.queryKey, people);
        for (const key of ["player", "feed", "threads", "thread", "reviews", "replies", "finder"]) {
          void queryClient.invalidateQueries({ queryKey: [key] });
        }
        notify.success(DONE[action](username));
        return true;
      } catch (err) {
        fail(err);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [queryClient, fail],
  );
  return { act, busy };
}

/** For buttons that need an account: sends a guest to log in and back here, and says so. */
export function useNeedsLogin() {
  const { user } = useSession();
  const navigate = useNavigate();
  return useCallback((): boolean => {
    if (user) return false;
    const { pathname, search } = window.location;
    void navigate({ to: "/login", search: { next: pathname + search } });
    return true;
  }, [user, navigate]);
}
