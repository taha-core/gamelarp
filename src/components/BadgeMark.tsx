import {
  Compass,
  Flame,
  Globe,
  HeartCrack,
  Layers,
  ListChecks,
  PenLine,
  RotateCcw,
  Shield,
  Skull,
  Sprout,
  Swords,
  Target,
  Trophy,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  "first-finish": Trophy,
  "five-finishes": Flame,
  "ten-finishes": Swords,
  "twenty-five-finishes": Sprout,
  "three-genres": Compass,
  "every-genre": Globe,
  "pain-five": HeartCrack,
  "pain-five-times-five": Skull,
  "full-clear": ListChecks,
  replay: RotateCcw,
  "three-reviews": PenLine,
  "collection-of-five": Layers,
  "seven-days": Shield,
  challenge: Target,
};

/** The picture of a badge. Solid once it is earned. */
export function BadgeMark({ badge, earned = true }: { badge: string; earned?: boolean }) {
  const Icon = ICONS[badge] ?? Trophy;
  return (
    <span className={earned ? "badge-mark on" : "badge-mark"} aria-hidden="true">
      <Icon />
    </span>
  );
}
