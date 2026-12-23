import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useFailure, useSession } from "@/hooks/use-account";
import { useFeature } from "@/hooks/use-features";
import { api } from "@/lib/api";
import { EMPTY_PC, hasPc, type Pc } from "@/lib/hardware";

const KEY = "gamelarp.pc";

const accountPc = queryOptions({
  queryKey: ["pc", "account"],
  queryFn: () => api<Pc>("/me/pc"),
  staleTime: Infinity,
});

/** The PC typed in on this device: for this visit, and longer if the player wants that. */
const devicePc = queryOptions({
  queryKey: ["pc", "device"],
  queryFn: (): Pc => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Pc> | null;
      return { ...EMPTY_PC, ...saved };
    } catch {
      return EMPTY_PC;
    }
  },
  staleTime: Infinity,
  gcTime: Infinity,
});

/** The player's PC, or null. With an account it can be kept there, where only they see it. */
export function usePc() {
  const queryClient = useQueryClient();
  const { user } = useSession();
  const on = useFeature("discovery");
  const fail = useFailure();
  const account = useQuery({ ...accountPc, enabled: user !== null && on }).data;
  const device = useQuery(devicePc).data;
  const saved = user && account && hasPc(account) ? account : null;
  const pc = saved ?? (device && hasPc(device) ? device : null);

  const save = useCallback(
    async (next: Pc, keep: boolean): Promise<boolean> => {
      try {
        if (user && on && (keep || saved)) {
          const stored = keep
            ? await api<Pc>("/me/pc", { method: "PUT", body: { json: next } })
            : await api<Pc>("/me/pc", { method: "DELETE" });
          queryClient.setQueryData(accountPc.queryKey, stored);
        }
      } catch (err) {
        fail(err);
        return false;
      }
      queryClient.setQueryData(devicePc.queryKey, next);
      try {
        if (keep && !user) localStorage.setItem(KEY, JSON.stringify(next));
        else localStorage.removeItem(KEY);
      } catch {
        // Storage is blocked: the PC lasts for this visit.
      }
      return true;
    },
    [user, on, saved, queryClient, fail],
  );

  return { pc, save, inAccount: saved !== null, hasAccount: user !== null && on };
}
