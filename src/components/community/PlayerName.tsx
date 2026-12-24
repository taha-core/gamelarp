import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { mediaUrl } from "@/lib/api";
import { playerName, type Player } from "@/lib/community";

export function Avatar({
  player,
  size = 40,
}: {
  player: Pick<Player, "username" | "displayName" | "avatar"> | null;
  size?: number;
}) {
  const style = { width: size, height: size, fontSize: size * 0.44 };
  // Uploads from before they were kept in the database can be gone.
  const [lost, setLost] = useState<string | null>(null);
  if (player?.avatar && player.avatar !== lost) {
    return (
      <img
        className="avatar"
        src={mediaUrl(player.avatar, size <= 96)}
        alt=""
        width={size}
        height={size}
        style={style}
        loading="lazy"
        onError={() => setLost(player.avatar)}
      />
    );
  }
  const name = player ? (player.displayName ?? player.username) : "?";
  return (
    <span className="avatar" style={style} aria-hidden="true">
      {[...name][0]?.toUpperCase()}
    </span>
  );
}

/** Picture and name, leading to the profile if there is one for others. */
export function PlayerLine({ player, children }: { player: Player | null; children?: ReactNode }) {
  return (
    <div className="who">
      <Avatar player={player} />
      <div>
        <PlayerName player={player} />
        {children && <p className="meta">{children}</p>}
      </div>
    </div>
  );
}

export function PlayerName({ player }: { player: Player | null }) {
  const name = playerName(player);
  if (!player?.open) return <b>{name}</b>;
  return (
    <Link to="/players/$username" params={{ username: player.username }}>
      <b>{name}</b>
      {player.displayName && <span className="meta"> @{player.username}</span>}
    </Link>
  );
}
