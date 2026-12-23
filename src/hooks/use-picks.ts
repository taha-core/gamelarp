import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useFailure, useSession } from "@/hooks/use-account";
import { useFeature } from "@/hooks/use-features";
import { api } from "@/lib/api";
import type { Answers } from "@/lib/picks";

export interface Picks {
  answers: Answers | null;
  hidden: string[];
  less: string[];
}
const NONE: Picks = { answers: null, hidden: [], less: [] };
const KEY = "gamelarp.picks";

const accountPicks = queryOptions({
  queryKey: ["picks", "account"],
  queryFn: () => api<Picks>("/me/picks"),
  staleTime: Infinity,
});
const devicePicks = queryOptions({
  queryKey: ["picks", "device"],
  queryFn: (): Picks => {
    try {
      return { ...NONE, ...(JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Picks>) };
    } catch {
      return NONE;
    }
  },
  staleTime: Infinity,
});

/** What the visitor said about suggestions: in the account when there is one, else on this device. */
export function usePicks() {
  const queryClient = useQueryClient();
  const { user } = useSession();
  const on = useFeature("picks");
  const fail = useFailure();
  const inAccount = user !== null && on;
  const { data: account, isPending } = useQuery({ ...accountPicks, enabled: inAccount });
  const { data: device } = useQuery({ ...devicePicks, enabled: !inAccount });
  const picks = (inAccount ? account : device) ?? NONE;

  const change = useCallback(
    async (next: Picks, send: () => Promise<Picks>): Promise<boolean> => {
      if (inAccount) {
        try {
          queryClient.setQueryData(accountPicks.queryKey, await send());
          return true;
        } catch (err) {
          fail(err);
          return false;
        }
      }
      queryClient.setQueryData(devicePicks.queryKey, next);
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Storage is blocked: it holds for this visit.
      }
      return true;
    },
    [inAccount, queryClient, fail],
  );

  return {
    picks,
    ready: !inAccount || !isPending,
    saveAnswers: (answers: Answers) =>
      change({ ...picks, answers }, () =>
        api<Picks>("/me/picks", { method: "PUT", body: { json: answers } }),
      ),
    feedback: (slug: string, kind: "HIDE" | "LESS" | "NONE") => {
      const without = (list: string[]) => list.filter((s) => s !== slug);
      return change(
        {
          ...picks,
          hidden: [...without(picks.hidden), ...(kind === "HIDE" ? [slug] : [])],
          less: [...without(picks.less), ...(kind === "LESS" ? [slug] : [])],
        },
        () => api<Picks>(`/me/picks/${slug}`, { method: "PUT", body: { json: { kind } } }),
      );
    },
    reset: () => change(NONE, () => api<Picks>("/me/picks", { method: "DELETE" })),
  };
}
