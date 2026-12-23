import { Setting, Toggle } from "@/components/account/Setting";
import { useFeature } from "@/hooks/use-features";
import { useSaveSettings } from "@/hooks/use-settings";
import type { Settings } from "@/lib/account";
import { VISIBILITY, type Visibility } from "@/lib/shelf";

type Key = "profileVisibility" | "activityVisibility" | "collectionVisibility";

const ROWS: { key: Key; title: string; text: string }[] = [
  {
    key: "profileVisibility",
    title: "Your profile",
    text: "The page with your name, picture and what you chose to show on it",
  },
  {
    key: "activityVisibility",
    title: "What you're up to",
    text: "Finished games, reviews and public collections in the community feed. Only what happens after you turn it on",
  },
  {
    key: "collectionVisibility",
    title: "Your games",
    text: "Which games are in your library and their status, so friends can compare. Never your hours, dates or notes",
  },
];

/** Who sees what. Everything is private until the player says otherwise. */
export default function PrivacyTab({ settings }: { settings: Settings }) {
  const save = useSaveSettings();
  const community = useFeature("community");
  const achievements = useFeature("achievements");
  return (
    <div className="settings">
      <p className="lead">
        Nothing here is visible to anybody until you change it. Your email, notes, hours and PC
        never are.
      </p>
      {community &&
        ROWS.map(({ key, title, text }) => (
          <Setting key={key} title={title} text={text}>
            <label className="fld">
              <span>Who can see it</span>
              <select
                value={settings[key]}
                onChange={(e) => void save({ [key]: e.target.value as Visibility })}
              >
                {VISIBILITY.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </Setting>
        ))}
      {achievements && (
        <Setting title="Leaderboards" text="Shows your name, level and points to other players">
          <Toggle
            label="Take part"
            on={settings.leaderboard}
            onChange={(leaderboard) => void save({ leaderboard })}
          />
        </Setting>
      )}
    </div>
  );
}
