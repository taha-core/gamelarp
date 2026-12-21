import { Annoyed, Flame, HeartCrack, Skull, type LucideIcon } from "lucide-react";
import { VIBE_OPTIONS, withoutEmoji, type VibeOption } from "@/data/catalog";

const ICONS: Record<VibeOption, LucideIcon> = {
  "🔥 Peak": Flame,
  "😭 Emotional": HeartCrack,
  "💀 Brutal": Skull,
  "🥱 Mid": Annoyed,
};

/** The API and database store the vibe with its emoji; the site draws an icon instead. */
export const VIBES = VIBE_OPTIONS.map((value) => ({
  value,
  label: withoutEmoji(value),
  icon: ICONS[value],
}));

export function getVibe(value: string) {
  return VIBES.find((vibe) => vibe.value === value);
}
