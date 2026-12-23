import { Check } from "lucide-react";
import { GameArt } from "@/components/GameArt";
import type { Game } from "@/data/catalog";

/** The "saved to your library" toast (src/lib/notify.ts). */
export function SavedToast({
  game,
  what,
  status,
}: {
  game: Game | undefined;
  what: string;
  status: string;
}) {
  return (
    <div className="saved-toast">
      {game && <GameArt game={game} kind="cover" sizes="48px" eager />}
      <div>
        <strong>{game?.title}</strong>
        <span>
          {what}: {status}
        </span>
      </div>
      <Check aria-hidden="true" />
    </div>
  );
}
