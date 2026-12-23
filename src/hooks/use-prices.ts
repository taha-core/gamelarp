import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useSession } from "@/hooks/use-account";
import { useFeature } from "@/hooks/use-features";
import { useSaveSettings, useSettings } from "@/hooks/use-settings";
import { allPricesQueryOptions } from "@/lib/prices";

const KEY = "gamelarp.region";

/** The country a guest picked on this device. */
const deviceRegion = queryOptions({
  queryKey: ["region", "device"],
  queryFn: () => {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  staleTime: Infinity,
  gcTime: Infinity,
});

/** The country in the browser's language, "en-PK": only a first guess. */
const guess = (): string => {
  try {
    return new Intl.Locale(navigator.language).region ?? "US";
  } catch {
    return "US";
  }
};

/** Where the player buys games, and every game's price there. */
export function usePrices(needed = true) {
  const on = useFeature("prices");
  const { user } = useSession();
  const settings = useSettings();
  const device = useQuery(deviceRegion);
  const save = useSaveSettings();
  const queryClient = useQueryClient();
  const picked = (user ? settings?.region : device.data) ?? null;
  const known = user ? settings !== undefined : device.isFetched;
  const currency = settings?.currency ?? null;
  const wanted = picked ?? guess();
  const first = useQuery({
    ...allPricesQueryOptions(wanted, currency),
    enabled: on && known && needed,
  });
  // A guess that isn't read here gives way to a country that is.
  const other = !picked && first.data?.state === "WAITING" ? first.data.regions.at(0) : undefined;
  const second = useQuery({
    ...allPricesQueryOptions(other ?? wanted, currency),
    enabled: on && other !== undefined,
  });
  const all = other ? second : first;
  const setRegion = useCallback(
    (region: string) => {
      if (user) {
        void save({ region });
        return;
      }
      queryClient.setQueryData(deviceRegion.queryKey, region);
      try {
        localStorage.setItem(KEY, region);
      } catch {
        // Storage is blocked: the choice lasts for this visit.
      }
    },
    [user, save, queryClient],
  );
  return { on, all, region: other ?? wanted, setRegion, currency };
}
