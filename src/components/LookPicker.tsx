import { useId, useSyncExternalStore, type CSSProperties } from "react";
import { HOUSE } from "@/data/palettes";
import { useSession } from "@/hooks/use-account";
import { useFeature } from "@/hooks/use-features";
import { useSaveSettings } from "@/hooks/use-settings";
import { LOOKS, lookOf, saveTheme, themeChoice, watchTheme, type Theme } from "@/lib/theme";

/** Every look as a small page in its own colours. A choice shows at once and goes with the player. */
export function LookPicker() {
  const name = useId();
  const choice = useSyncExternalStore(watchTheme, themeChoice);
  const { user } = useSession();
  const synced = useFeature("account");
  const save = useSaveSettings();
  const pick = (theme: Theme | null) => {
    saveTheme(theme);
    if (user && synced) void save({ theme });
  };
  return (
    <div className="look-list" role="radiogroup" aria-label="Colours">
      {(Object.keys(LOOKS) as Theme[]).map((theme) => {
        const { name: label, tone, palette = HOUSE, plain } = lookOf(theme);
        return (
          <label key={theme} className="look">
            <input
              type="radio"
              className="sr-only"
              name={name}
              checked={choice === theme}
              onChange={() => pick(theme)}
            />
            <span
              className="look-swatch"
              data-look={theme}
              data-tone={tone}
              data-plain={plain}
              style={
                { "--c1": palette[0], "--c2": palette[1], "--c3": palette[2] } as CSSProperties
              }
            />
            {label}
          </label>
        );
      })}
      <label className="chk">
        <input type="radio" name={name} checked={choice === null} onChange={() => pick(null)} />
        Same as my system
      </label>
    </div>
  );
}
