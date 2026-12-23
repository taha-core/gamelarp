import { useMemo, useState, useSyncExternalStore } from "react";
import { Setting, Toggle } from "@/components/account/Setting";
import { PcForm } from "@/components/library/PcForm";
import { usePc } from "@/hooks/use-pc";
import { useSaveSettings } from "@/hooks/use-settings";
import type { Account, Category, Settings } from "@/lib/account";
import { timeZone } from "@/lib/days";
import { saveTheme, themeChoice, watchTheme } from "@/lib/theme";
import { motionChoice, setMotion } from "@/motion/prefs";

const CATEGORIES: { value: Category; label: string; text: string }[] = [
  { value: "SOCIAL", label: "Friends and replies", text: "Requests, follows and answers to you" },
  { value: "PROGRESS", label: "Badges and levels", text: "When you earn something" },
  { value: "DEALS", label: "Prices", text: "When a price alert you set comes true" },
  { value: "SYNC", label: "Connections", text: "When Steam needs you to log in again" },
];

const zones = (): string[] => Intl.supportedValuesOf("timeZone");
const currencies = (): string[] => Intl.supportedValuesOf("currency");
// Two letters that the browser has a name for are a country.
const regions = () => {
  const names = new Intl.DisplayNames(undefined, { type: "region", fallback: "none" });
  const list: { code: string; name: string }[] = [];
  for (let a = 65; a <= 90; a++) {
    for (let b = 65; b <= 90; b++) {
      const code = String.fromCharCode(a, b);
      const name = names.of(code);
      if (name && !["EU", "EZ", "UN", "XA", "XB", "XK", "QO", "ZZ"].includes(code))
        list.push({ code, name });
    }
  }
  return list.sort((x, y) => x.name.localeCompare(y.name));
};

/** How the site looks here, where the player lives, and what may interrupt them. */
export default function SettingsTab({
  account,
  settings,
}: {
  account: Account;
  settings: Settings;
}) {
  const save = useSaveSettings();
  const theme = useSyncExternalStore(watchTheme, themeChoice);
  const { pc } = usePc();
  const [pcOpen, setPcOpen] = useState(false);
  const places = useMemo(
    () => ({ zones: zones(), currencies: currencies(), regions: regions() }),
    [],
  );

  const pickTheme = (choice: Settings["theme"]) => {
    saveTheme(choice);
    void save({ theme: choice });
  };
  const pickMotion = async (choice: "on" | "off") => {
    await save({ motion: choice });
    if (choice !== motionChoice()) setMotion(choice === "on");
  };
  const switchCategory = (
    list: "mutedCategories" | "emailCategories",
    category: Category,
    on: boolean,
  ) =>
    void save({
      [list]: on ? [...settings[list], category] : settings[list].filter((c) => c !== category),
    });

  return (
    <div className="settings">
      <Setting title="Look" text="Follows you to every device you log in on">
        <label className="fld">
          <span>Colours</span>
          <select
            value={theme ?? ""}
            onChange={(e) => pickTheme((e.target.value || null) as Settings["theme"])}
          >
            <option value="">Same as my system</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
        <label className="fld">
          <span>Animations</span>
          <select
            value={motionChoice() ?? ""}
            onChange={(e) => void pickMotion(e.target.value as "on" | "off")}
          >
            {motionChoice() === null && <option value="">Same as my system</option>}
            <option value="on">On</option>
            <option value="off">Off</option>
          </select>
        </label>
      </Setting>
      <Setting
        title="Where you are"
        text="The time zone decides which day an evening counts for. Country and currency are for prices"
      >
        <label className="fld">
          <span>Time zone</span>
          <select
            value={settings.timezone ?? ""}
            onChange={(e) => void save({ timezone: e.target.value || null })}
          >
            <option value="">This device ({timeZone().replaceAll("_", " ")})</option>
            {places.zones.map((zone) => (
              <option key={zone} value={zone}>
                {zone.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>
        <label className="fld">
          <span>Country</span>
          <select
            value={settings.region ?? ""}
            onChange={(e) => void save({ region: e.target.value || null })}
          >
            <option value="">Not set</option>
            {places.regions.map(({ code, name }) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="fld">
          <span>Currency</span>
          <select
            value={settings.currency ?? ""}
            onChange={(e) => void save({ currency: e.target.value || null })}
          >
            <option value="">Not set</option>
            {places.currencies.map((currency) => (
              <option key={currency}>{currency}</option>
            ))}
          </select>
        </label>
      </Setting>
      <Setting title="Your PC" text="Used to say what it can run. Only you see it">
        <p className="setting-value">
          {pc
            ? [pc.cpu, pc.gpu, pc.ramGb && `${pc.ramGb} GB`].filter(Boolean).join(", ")
            : "Not set"}
        </p>
        <button type="button" className="btn sm ghost" onClick={() => setPcOpen(true)}>
          {pc ? "Change" : "Add it"}
        </button>
      </Setting>
      <Setting
        title="Notifications"
        text={
          account.mail
            ? account.user.emailVerified
              ? "News about your account itself always arrives, here and by email"
              : "Confirm your email first if you want any of these by email"
            : "They appear here on the site. This server doesn't send emails"
        }
      >
        <ul className="notice-kinds">
          {CATEGORIES.map(({ value, label, text }) => (
            <li key={value}>
              <p>
                {label}
                <small>{text}</small>
              </p>
              <Toggle
                label="On the site"
                on={!settings.mutedCategories.includes(value)}
                onChange={(on) => switchCategory("mutedCategories", value, !on)}
              />
              {account.mail && account.user.emailVerified && (
                <Toggle
                  label="Email"
                  on={
                    settings.emailCategories.includes(value) &&
                    !settings.mutedCategories.includes(value)
                  }
                  onChange={(on) => switchCategory("emailCategories", value, on)}
                />
              )}
            </li>
          ))}
        </ul>
      </Setting>
      {pcOpen && <PcForm onClose={() => setPcOpen(false)} />}
    </div>
  );
}
