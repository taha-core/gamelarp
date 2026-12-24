import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";
import { useFailure, useSession } from "@/hooks/use-account";
import { useFeature } from "@/hooks/use-features";
import {
  noticesQueryOptions,
  saveSettings,
  settingsQueryOptions,
  type Settings,
} from "@/lib/account";
import { setTimeZone } from "@/lib/days";
import { saveTheme, themeChoice } from "@/lib/theme";
import { motionChoice, setMotion } from "@/motion/prefs";

/** The player's settings, once loaded. Undefined for guests: their choices stay in the browser. */
export function useSettings(): Settings | undefined {
  const { user } = useSession();
  const on = useFeature("account");
  const { data } = useQuery({ ...settingsQueryOptions, enabled: user !== null && on });
  return user ? data : undefined;
}

/** Counts the saves: with several under way, only the last one's answer is still true. */
let saves = 0;

/** Saves some settings. Resolves to false after a failure, which the player has then seen. */
export function useSaveSettings() {
  const queryClient = useQueryClient();
  const fail = useFailure();
  return useCallback(
    async (changes: Partial<Settings>): Promise<boolean> => {
      const { queryKey } = settingsQueryOptions;
      const before = queryClient.getQueryData(queryKey);
      const mine = ++saves;
      // Shown at once, taken back if the server refuses.
      if (before) queryClient.setQueryData(queryKey, { ...before, ...changes });
      try {
        const saved = await saveSettings(changes);
        if (mine === saves) queryClient.setQueryData(queryKey, saved);
        return true;
      } catch (err) {
        if (mine === saves) queryClient.setQueryData(queryKey, before);
        fail(err);
        return false;
      }
    },
    [queryClient, fail],
  );
}

/**
 * Makes theme and motion follow the player between devices. What the account says wins; a choice
 * only this browser knows is handed to the account.
 */
export function usePreferenceSync() {
  const settings = useSettings();
  const save = useSaveSettings();
  const { theme, motion } = settings ?? {};
  const known = settings !== undefined;
  const zone = settings?.timezone;
  useEffect(() => setTimeZone(zone), [zone]);
  useEffect(() => {
    if (!known) return;
    const here = { theme: themeChoice(), motion: motionChoice() };
    const missing: Partial<Settings> = {};
    if (theme && theme !== here.theme) saveTheme(theme);
    else if (!theme && here.theme) missing.theme = here.theme;
    if (!motion && here.motion) missing.motion = here.motion;
    if (Object.keys(missing).length > 0) void save(missing);
    // Reloads the page, so it comes last.
    if (motion && motion !== here.motion) setMotion(motion === "on");
    // Only when the account's answer changes, not when this browser's choice does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known, theme, motion]);
}

export function useNotices() {
  const { user } = useSession();
  const on = useFeature("account");
  return useQuery({ ...noticesQueryOptions, enabled: user !== null && on });
}
